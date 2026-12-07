"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
    FlaskConical,
    GraduationCap,
    Info,
    Link2,
    Loader2,
    RotateCcw,
    X,
} from "lucide-react";
import { fetchGrades } from "@/lib/api/aurion";
import { useAurionWarm } from "@/lib/hooks/use-aurion-warm";
import { getCurrentSemesterKey } from "@/lib/utils/grades";
import { getFromStorage, saveToStorage } from "@/lib/utils/storage";
import { fadeIn, staggerGroup } from "@/lib/motion";
import { cn } from "@/lib/utils/cn";
import type { Grade } from "@/types/aurion";
import type { Isen3Semester, Isen3Track } from "@/lib/data/isen3-curriculum";
import {
    computeIsen3Summary,
    createIsen3DemoGrades,
    getIsen3GradeKey,
    matchGradesToIsen3,
    type EvaluatedUe,
    type ManualGradeAssignments,
    type SimulatedGradesMap,
} from "@/lib/utils/isen3-grades";
import { PullToRefresh } from "@/components/pull-to-refresh";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { GradeInput, Isen3GradesTable, PredictionPill } from "./grades-table";

// ---------------------------------------------------------------------------
// Persistance
// ---------------------------------------------------------------------------

const KEY_TRACK = "isen3_track";
const KEY_SIMULATED = "isen3_simulated";
const KEY_ASSIGNMENTS = "isen3_manual_assignments";
const KEY_TARGET = "isen3_target";
const KEY_REMEDIATION = "isen3_include_remediation";

const TARGET_PRESETS = [10, 12, 14, 16];
const DEFAULT_TARGET = 10;

function readTrack(): Isen3Track | null {
    const raw = getFromStorage(KEY_TRACK);
    return raw === "prepa" || raw === "neo_cpge" ? raw : null;
}

function readNumberRecord(key: string): Record<string, number> {
    try {
        const parsed: unknown = JSON.parse(getFromStorage(key) ?? "{}");
        if (!parsed || typeof parsed !== "object") return {};
        const out: Record<string, number> = {};
        for (const [k, v] of Object.entries(parsed)) {
            if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
        }
        return out;
    } catch {
        return {};
    }
}

function readStringRecord(key: string): Record<string, string> {
    try {
        const parsed: unknown = JSON.parse(getFromStorage(key) ?? "{}");
        if (!parsed || typeof parsed !== "object") return {};
        const out: Record<string, string> = {};
        for (const [k, v] of Object.entries(parsed)) {
            if (typeof v === "string" && v) out[k] = v;
        }
        return out;
    } catch {
        return {};
    }
}

function readTarget(): number {
    const n = parseFloat(getFromStorage(KEY_TARGET) ?? "");
    return Number.isFinite(n) ? Math.min(20, Math.max(0, n)) : DEFAULT_TARGET;
}

function countMatched(matchedBySlot: Record<string, Grade[]>): number {
    return Object.values(matchedBySlot).reduce((a, g) => a + g.length, 0);
}

function fmt(value: number | null): string {
    return value !== null ? value.toFixed(2) : "—";
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export function Isen3Page() {
    const { t } = useTranslation();
    const { isWarming } = useAurionWarm();

    const {
        data: grades = [],
        refetch,
        isLoading,
        isFetching,
    } = useQuery<Grade[], Error>({
        queryKey: ["grades"],
        queryFn: async (): Promise<Grade[]> => {
            const res = await fetchGrades();
            // Même logique que GradesPage : on garde le cache en cas d'échec.
            if (!res?.success) {
                throw new Error("Failed to fetch grades");
            }
            return res.data ?? [];
        },
        enabled: !isWarming,
        staleTime: 1000 * 60 * 5,
        gcTime: 1000 * 60 * 60 * 24,
        refetchOnWindowFocus: true,
        placeholderData: (previousData) => previousData,
    });

    const isBusy = isWarming || isLoading || isFetching;

    // --- État persistant ---------------------------------------------------
    const [storedTrack, setStoredTrack] = useState<Isen3Track | null>(
        readTrack
    );
    const [simulated, setSimulated] = useState<SimulatedGradesMap>(() =>
        readNumberRecord(KEY_SIMULATED)
    );
    const [manualAssignments, setManualAssignments] =
        useState<ManualGradeAssignments>(() =>
            readStringRecord(KEY_ASSIGNMENTS)
        );
    const [target, setTarget] = useState<number>(readTarget);
    const [includeRemediation, setIncludeRemediation] = useState<boolean>(
        () => getFromStorage(KEY_REMEDIATION) === "true"
    );

    // --- État de session ---------------------------------------------------
    const [semesterChoice, setSemesterChoice] = useState<Isen3Semester | null>(
        null
    );
    // null = automatique (démo seulement si aucune note ISEN3 réelle)
    const [demoChoice, setDemoChoice] = useState<boolean | null>(null);
    // Simulations de la démo : en mémoire, jamais mélangées aux vraies.
    const [demoSimulated, setDemoSimulated] = useState<SimulatedGradesMap>({});
    const [ueTargets, setUeTargets] = useState<Record<string, number>>({});

    useEffect(() => {
        if (storedTrack) saveToStorage(KEY_TRACK, storedTrack);
    }, [storedTrack]);
    useEffect(() => {
        saveToStorage(KEY_SIMULATED, JSON.stringify(simulated));
    }, [simulated]);
    useEffect(() => {
        saveToStorage(KEY_ASSIGNMENTS, JSON.stringify(manualAssignments));
    }, [manualAssignments]);
    useEffect(() => {
        saveToStorage(KEY_TARGET, String(target));
    }, [target]);
    useEffect(() => {
        saveToStorage(KEY_REMEDIATION, String(includeRemediation));
    }, [includeRemediation]);

    // --- Détection (notes réelles uniquement) --------------------------------
    const detection = useMemo(() => {
        const tentative = storedTrack ?? "prepa";
        const s5 = matchGradesToIsen3(grades, 5, tentative, manualAssignments);
        const s6 = matchGradesToIsen3(grades, 6, tentative, manualAssignments);
        return {
            s5Count: countMatched(s5.matchedBySlot),
            s6Count: countMatched(s6.matchedBySlot),
            detectedTrack: s5.detectedTrack ?? s6.detectedTrack,
        };
    }, [grades, storedTrack, manualAssignments]);

    const track: Isen3Track = storedTrack ?? detection.detectedTrack ?? "prepa";

    const defaultSemester: Isen3Semester =
        getCurrentSemesterKey().endsWith("-S1") ||
        (detection.s5Count > 0 && detection.s6Count === 0)
            ? 5
            : 6;
    const semester = semesterChoice ?? defaultSemester;

    const hasRealData = detection.s5Count + detection.s6Count > 0;
    const isDemo = demoChoice ?? (!isBusy && !hasRealData);

    const demoGrades = useMemo(
        () => (isDemo ? createIsen3DemoGrades(semester, track) : []),
        [isDemo, semester, track]
    );

    const activeSimulated = isDemo ? demoSimulated : simulated;
    const setActiveSimulated = isDemo ? setDemoSimulated : setSimulated;
    const remediationActive = semester === 5 && includeRemediation;

    const summary = useMemo(
        () =>
            computeIsen3Summary({
                grades: isDemo ? demoGrades : grades,
                semester,
                track,
                includeRemediation: remediationActive,
                simulated: activeSimulated,
                manualAssignments: isDemo ? undefined : manualAssignments,
                targetAverage: target,
                ueTargets,
            }),
        [
            isDemo,
            demoGrades,
            grades,
            semester,
            track,
            remediationActive,
            activeSimulated,
            manualAssignments,
            target,
            ueTargets,
        ]
    );

    // --- Slots du semestre actif (pour l'association manuelle) -------------
    const slotOptions = useMemo(
        () =>
            summary.ues.flatMap((u) =>
                u.modules
                    .filter((m) => !m.module.ungraded)
                    .flatMap((m) =>
                        m.slots.map((s) => ({
                            id: s.slot.id,
                            label: `${u.ue.code} · ${t(
                                `isen3Page.modules.${m.module.id}`
                            )} · ${t(`isen3Page.evalTypes.${s.slot.type}`)}`,
                        }))
                    )
            ),
        [summary.ues, t]
    );

    const assignmentRows = useMemo(() => {
        if (isDemo) return [];
        const slotIds = new Set(slotOptions.map((o) => o.id));
        const seen = new Set<string>();
        const rows: Grade[] = [];
        for (const g of summary.unmatchedGrades) {
            const key = getIsen3GradeKey(g);
            if (seen.has(key)) continue;
            seen.add(key);
            rows.push(g);
        }
        for (const g of grades) {
            const key = getIsen3GradeKey(g);
            if (seen.has(key)) continue;
            const assigned = manualAssignments[key];
            if (assigned && slotIds.has(assigned)) {
                seen.add(key);
                rows.push(g);
            }
        }
        return rows;
    }, [
        isDemo,
        slotOptions,
        summary.unmatchedGrades,
        grades,
        manualAssignments,
    ]);

    // --- Actions -----------------------------------------------------------
    const handleRefresh = () => {
        void refetch();
    };

    const handleSimulate = (slotId: string, value: number | null) => {
        setActiveSimulated((prev) => {
            const next = { ...prev };
            if (value === null) delete next[slotId];
            else next[slotId] = value;
            return next;
        });
    };

    const handleApplyTarget = (ue: EvaluatedUe) => {
        const needed = ue.predictionForTarget.needed;
        if (needed === null) return;
        const value = Math.min(20, Math.max(0, Math.ceil(needed * 100) / 100));
        setActiveSimulated((prev) => {
            const next = { ...prev };
            for (const m of ue.modules) {
                if (m.module.ungraded || m.module.weightInUe <= 0) continue;
                for (const s of m.slots) {
                    if (s.effectiveValue === null) next[s.slot.id] = value;
                }
            }
            return next;
        });
    };

    const handleUeTargetChange = (ueId: string, value: number | null) => {
        setUeTargets((prev) => {
            const next = { ...prev };
            if (value === null) delete next[ueId];
            else next[ueId] = value;
            return next;
        });
    };

    const handleAssign = (grade: Grade, slotId: string | null) => {
        const key = getIsen3GradeKey(grade);
        setManualAssignments((prev) => {
            const next = { ...prev };
            if (slotId) next[key] = slotId;
            else delete next[key];
            return next;
        });
    };

    const handleReset = () => {
        setActiveSimulated({});
        setUeTargets({});
    };

    const ectsPct =
        summary.totalEcts > 0
            ? (summary.earnedEctsPredicted / summary.totalEcts) * 100
            : 0;

    const trackKey =
        track === "prepa" ? "isen3Page.trackPrepa" : "isen3Page.trackNeoCpge";
    const showLoading = isBusy && !isDemo && grades.length === 0;

    return (
        <PullToRefresh
            onRefresh={handleRefresh}
            className="space-y-4 pt-4"
            isPullable={!isBusy}
            pullingText={t("common.pullToRefresh")}
            refreshingText={t("common.refreshing")}
        >
            <motion.div
                variants={staggerGroup}
                initial="hidden"
                animate="show"
                className="space-y-3 pb-4"
            >
                {/* En-tête */}
                <motion.div variants={fadeIn} className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <GraduationCap className="h-5 w-5 text-primary" />
                        <h1 className="text-xl font-bold">
                            {t("isen3Page.title")}
                        </h1>
                        <Badge
                            variant="secondary"
                            className="px-1.5 py-0 text-[10px] font-semibold"
                        >
                            {t("isen3Page.badge")}
                        </Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">
                        {t("isen3Page.subtitle")}
                    </p>
                </motion.div>

                {/* Contrôles */}
                <motion.div variants={fadeIn}>
                    <Card className="overflow-hidden border-none bg-white shadow-md dark:bg-mauria-card">
                        <CardContent className="space-y-3 p-3">
                            <div className="flex flex-wrap items-center gap-3">
                                <Tabs
                                    value={String(semester)}
                                    onValueChange={(v) =>
                                        setSemesterChoice(v === "5" ? 5 : 6)
                                    }
                                >
                                    <TabsList className="h-9">
                                        <TabsTrigger value="5">
                                            {t("isen3Page.semester5")}
                                        </TabsTrigger>
                                        <TabsTrigger value="6">
                                            {t("isen3Page.semester6")}
                                        </TabsTrigger>
                                    </TabsList>
                                </Tabs>

                                <div className="flex items-center gap-2">
                                    <span className="text-xs text-muted-foreground">
                                        {t("isen3Page.trackLabel")}
                                    </span>
                                    <Tabs
                                        value={track}
                                        onValueChange={(v) =>
                                            setStoredTrack(
                                                v === "neo_cpge"
                                                    ? "neo_cpge"
                                                    : "prepa"
                                            )
                                        }
                                    >
                                        <TabsList className="h-9">
                                            <TabsTrigger value="prepa">
                                                {t("isen3Page.trackPrepa")}
                                            </TabsTrigger>
                                            <TabsTrigger value="neo_cpge">
                                                {t("isen3Page.trackNeoCpge")}
                                            </TabsTrigger>
                                        </TabsList>
                                    </Tabs>
                                </div>
                            </div>

                            {!storedTrack && detection.detectedTrack && (
                                <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                    <Info className="h-3 w-3 shrink-0" />
                                    {t("isen3Page.trackAutoDetected", {
                                        track: t(trackKey),
                                    })}
                                </p>
                            )}

                            <div className="flex flex-wrap items-center gap-2">
                                {semester === 5 && (
                                    <div className="mr-2 flex items-center gap-2">
                                        <Switch
                                            id="isen3-remediation"
                                            checked={includeRemediation}
                                            onCheckedChange={
                                                setIncludeRemediation
                                            }
                                        />
                                        <Label
                                            htmlFor="isen3-remediation"
                                            className="text-sm"
                                        >
                                            {t("isen3Page.includeRemediation")}
                                        </Label>
                                    </div>
                                )}
                                <Button
                                    type="button"
                                    size="sm"
                                    variant={isDemo ? "default" : "outline"}
                                    className="h-8 gap-1.5"
                                    onClick={() => setDemoChoice(!isDemo)}
                                >
                                    <FlaskConical className="h-3.5! w-3.5!" />
                                    {isDemo
                                        ? t("isen3Page.demoModeActive")
                                        : t("isen3Page.demoMode")}
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    className="h-8 gap-1.5"
                                    onClick={handleReset}
                                    disabled={
                                        Object.keys(activeSimulated).length ===
                                            0 &&
                                        Object.keys(ueTargets).length === 0
                                    }
                                >
                                    <RotateCcw className="h-3.5! w-3.5!" />
                                    {t("isen3Page.resetSimulations")}
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                </motion.div>

                {isDemo && (
                    <motion.div variants={fadeIn}>
                        <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                            <FlaskConical className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <p className="leading-snug">
                                {t("isen3Page.demoBanner")}
                            </p>
                        </div>
                    </motion.div>
                )}

                {showLoading ? (
                    <motion.div variants={fadeIn} className="py-12 text-center">
                        <div className="mx-auto max-w-md rounded-xl bg-mauria-card p-8 shadow-md">
                            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-muted-foreground/10">
                                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                            </div>
                            <h3 className="text-lg font-semibold">
                                {t("common.loading")}
                            </h3>
                        </div>
                    </motion.div>
                ) : (
                    <>
                        {/* KPI */}
                        <motion.div variants={fadeIn}>
                            <Card className="overflow-hidden border-none bg-white shadow-md dark:bg-mauria-card">
                                <CardContent className="space-y-3 p-3">
                                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                                        <div>
                                            <p className="text-xs text-muted-foreground">
                                                {t("isen3Page.realAverage")}
                                            </p>
                                            <p className="text-2xl font-bold tabular-nums">
                                                {fmt(summary.realAverage)}
                                                <span className="text-sm font-normal text-muted-foreground">
                                                    /20
                                                </span>
                                            </p>
                                        </div>
                                        <div>
                                            <p className="text-xs text-muted-foreground">
                                                {t(
                                                    "isen3Page.predictedAverage"
                                                )}
                                            </p>
                                            <p
                                                className={cn(
                                                    "text-2xl font-bold tabular-nums",
                                                    summary.predictedAverage !==
                                                        null &&
                                                        summary.predictedAverage >=
                                                            10
                                                        ? "text-green-700/80 dark:text-green-400/80"
                                                        : summary.predictedAverage !==
                                                            null
                                                          ? "text-amber-700/80 dark:text-amber-400/80"
                                                          : "text-muted-foreground"
                                                )}
                                            >
                                                {fmt(summary.predictedAverage)}
                                                <span className="text-sm font-normal text-muted-foreground">
                                                    /20
                                                </span>
                                            </p>
                                        </div>
                                        <div className="col-span-2 space-y-1.5 sm:col-span-1">
                                            <p className="text-xs text-muted-foreground">
                                                {t("isen3Page.ectsProgress")}
                                            </p>
                                            <p className="text-sm font-semibold tabular-nums">
                                                {t("isen3Page.ectsOfTotal", {
                                                    earned: summary.earnedEctsPredicted,
                                                    total: summary.totalEcts,
                                                })}
                                            </p>
                                            <Progress
                                                value={ectsPct}
                                                className="h-2"
                                            />
                                        </div>
                                    </div>

                                    <div className="space-y-2 border-t pt-3">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="mr-1 text-xs text-muted-foreground">
                                                {t("isen3Page.targetLabel")}
                                            </span>
                                            {TARGET_PRESETS.map((v) => (
                                                <Button
                                                    key={v}
                                                    type="button"
                                                    size="sm"
                                                    variant={
                                                        target === v
                                                            ? "default"
                                                            : "outline"
                                                    }
                                                    className="h-7 px-2.5 text-xs tabular-nums"
                                                    onClick={() => setTarget(v)}
                                                >
                                                    {v}
                                                </Button>
                                            ))}
                                            <GradeInput
                                                value={target}
                                                onCommit={(v) =>
                                                    setTarget(
                                                        v ?? DEFAULT_TARGET
                                                    )
                                                }
                                                placeholder={t(
                                                    "isen3Page.customTarget"
                                                )}
                                                ariaLabel={t(
                                                    "isen3Page.customTarget"
                                                )}
                                                className="h-7 w-20"
                                            />
                                        </div>
                                        <PredictionPill
                                            prediction={
                                                summary.semesterPrediction
                                            }
                                        />
                                    </div>
                                </CardContent>
                            </Card>
                        </motion.div>

                        {/* Notes Aurion non associées */}
                        {!isDemo && assignmentRows.length > 0 && (
                            <motion.div variants={fadeIn}>
                                <Card className="overflow-hidden border-none bg-white shadow-md dark:bg-mauria-card">
                                    <CardContent className="space-y-2 p-3">
                                        <div className="space-y-0.5">
                                            <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                                                <Link2 className="h-4 w-4" />
                                                {t(
                                                    "isen3Page.unmatched.title",
                                                    {
                                                        count: summary
                                                            .unmatchedGrades
                                                            .length,
                                                    }
                                                )}
                                            </h2>
                                            <p className="text-[11px] text-muted-foreground">
                                                {t(
                                                    "isen3Page.unmatched.description"
                                                )}
                                            </p>
                                        </div>
                                        <div className="divide-y">
                                            {assignmentRows.map((g) => {
                                                const key = getIsen3GradeKey(g);
                                                const assigned =
                                                    manualAssignments[key] ??
                                                    "";
                                                return (
                                                    <div
                                                        key={key}
                                                        className="flex flex-wrap items-center gap-2 py-2"
                                                    >
                                                        <div className="min-w-0 flex-1">
                                                            <p className="truncate text-sm font-medium">
                                                                {g.name}
                                                            </p>
                                                            <p className="truncate text-[10px] text-muted-foreground">
                                                                {g.code}
                                                            </p>
                                                        </div>
                                                        <span className="text-sm font-bold tabular-nums">
                                                            {g.grade}
                                                        </span>
                                                        <Select
                                                            value={assigned}
                                                            onValueChange={(
                                                                v
                                                            ) =>
                                                                handleAssign(
                                                                    g,
                                                                    v
                                                                )
                                                            }
                                                        >
                                                            <SelectTrigger className="h-8 w-full text-xs sm:w-64">
                                                                <SelectValue
                                                                    placeholder={t(
                                                                        "isen3Page.unmatched.assignPlaceholder"
                                                                    )}
                                                                />
                                                            </SelectTrigger>
                                                            <SelectContent>
                                                                {slotOptions.map(
                                                                    (o) => (
                                                                        <SelectItem
                                                                            key={
                                                                                o.id
                                                                            }
                                                                            value={
                                                                                o.id
                                                                            }
                                                                            className="text-xs"
                                                                        >
                                                                            {
                                                                                o.label
                                                                            }
                                                                        </SelectItem>
                                                                    )
                                                                )}
                                                            </SelectContent>
                                                        </Select>
                                                        {assigned && (
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="icon"
                                                                className="h-8 w-8 text-muted-foreground"
                                                                aria-label={t(
                                                                    "isen3Page.unmatched.clearAssignment"
                                                                )}
                                                                title={t(
                                                                    "isen3Page.unmatched.clearAssignment"
                                                                )}
                                                                onClick={() =>
                                                                    handleAssign(
                                                                        g,
                                                                        null
                                                                    )
                                                                }
                                                            >
                                                                <X />
                                                            </Button>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </CardContent>
                                </Card>
                            </motion.div>
                        )}

                        {/* Tableau par UE */}
                        <motion.div variants={fadeIn}>
                            <Isen3GradesTable
                                key={`${semester}-${track}-${isDemo ? "demo" : "real"}`}
                                ues={summary.ues}
                                ueTargets={ueTargets}
                                onSimulate={handleSimulate}
                                onApplyTarget={handleApplyTarget}
                                onUeTargetChange={handleUeTargetChange}
                            />
                        </motion.div>
                    </>
                )}
            </motion.div>
        </PullToRefresh>
    );
}
