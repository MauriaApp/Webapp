"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
    ChevronDown,
    FlaskConical,
    Info,
    Link2,
    RotateCcw,
    SlidersHorizontal,
    Target,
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
    computeNeededGradeForUe,
    createIsen3DemoGrades,
    getIsen3GradeKey,
    matchGradesToIsen3,
    type EvaluatedUe,
    type ManualGradeAssignments,
    type SimulatedGradesMap,
} from "@/lib/utils/isen3-grades";
import { PullToRefresh } from "@/components/pull-to-refresh";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { LiveGradeInput } from "./grades-input";
import { Isen3GradesTable } from "./ue-cards";

// ---------------------------------------------------------------------------
// Persistance
// ---------------------------------------------------------------------------

const KEY_TRACK = "isen3_track";
const KEY_SIMULATED = "isen3_simulated";
const KEY_ASSIGNMENTS = "isen3_manual_assignments";
const KEY_REMEDIATION = "isen3_include_remediation";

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
    const [predictionScope, setPredictionScope] = useState<string | null>(null);
    const [semesterTarget, setSemesterTarget] = useState<number | null>(10);
    const [optionsOpen, setOptionsOpen] = useState(false);
    const [unmatchedOpen, setUnmatchedOpen] = useState(false);
    // Which UE cards are expanded. Lives here rather than inside the table so
    // that changing an option (semester, track, demo mode) — which remounts
    // the table through its key — does not reopen a card.
    const [openUeIds, setOpenUeIds] = useState<Record<string, boolean>>({});
    const [openUeInitialized, setOpenUeInitialized] = useState(false);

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
    const semesterScope = `${semester}-${track}-${isDemo}`;
    const predictionOpen = predictionScope === semesterScope;

    const summary = useMemo(
        () =>
            computeIsen3Summary({
                grades: isDemo ? demoGrades : grades,
                semester,
                track,
                includeRemediation: remediationActive,
                simulated: activeSimulated,
                manualAssignments: isDemo ? undefined : manualAssignments,
                ueTargets,
                targetAverage: semesterTarget ?? undefined,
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
            ueTargets,
            semesterTarget,
        ]
    );

    const prediction = summary.semesterPrediction;
    const predictionKey = {
        already_secured: "alreadySecured",
        achievable: "achievable",
        impossible: "impossible",
        no_remaining: "noRemaining",
    }[prediction.status];

    // Expand the first UE that is not remediation, once, when the page is
    // reached: the grades arrive asynchronously, so this waits for them.
    useEffect(() => {
        if (openUeInitialized) return;
        const first = [...summary.ues]
            .sort((a, b) =>
                a.ue.code.localeCompare(b.ue.code, undefined, { numeric: true })
            )
            .find((ue) => !ue.ue.remediation)?.ue.id;
        if (!first) return;
        setOpenUeIds({ [first]: true });
        setOpenUeInitialized(true);
    }, [summary.ues, openUeInitialized]);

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

    const handleToggleUe = (ueId: string) => {
        setOpenUeIds((prev) => ({ ...prev, [ueId]: !prev[ueId] }));
    };

    const handleSimulate = (slotId: string, value: number | null) => {
        setActiveSimulated((prev) => {
            const next = { ...prev };
            if (value === null) delete next[slotId];
            else next[slotId] = value;
            return next;
        });
    };

    // Quand l'élève tape une note dans "Quelle moyenne vises-tu ?",
    // remplit directement les épreuves restantes de l'UE avec la note exacte
    // nécessaire (ou les efface si le champ est vidé).
    const handleUeGoalChange = (ue: EvaluatedUe, goal: number | null) => {
        setUeTargets((prev) => {
            const next = { ...prev };
            if (goal === null) delete next[ue.ue.id];
            else next[ue.ue.id] = goal;
            return next;
        });

        const calc = computeNeededGradeForUe(ue, goal ?? 10);
        if (!calc) return;

        if (goal === null) {
            setActiveSimulated((prev) => {
                const next = { ...prev };
                for (const id of calc.remainingSlotIds) {
                    delete next[id];
                }
                return next;
            });
            return;
        }

        const fillVal = Math.min(
            20,
            Math.max(0, Math.ceil(Math.max(0, calc.needed) * 100) / 100)
        );
        setActiveSimulated((prev) => {
            const next = { ...prev };
            for (const id of calc.remainingSlotIds) {
                next[id] = fillVal;
            }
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
            ? Math.round((summary.earnedEctsPredicted / summary.totalEcts) * 100)
            : 0;

    const avgDiffers =
        summary.predictedAverage !== null &&
        summary.realAverage !== null &&
        Math.abs(summary.predictedAverage - summary.realAverage) > 0.005;
    const shownAvg = avgDiffers
        ? summary.predictedAverage
        : (summary.realAverage ?? summary.predictedAverage);

    const hasSimulations =
        Object.keys(activeSimulated).length > 0 ||
        Object.keys(ueTargets).length > 0;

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
                className="space-y-3 pb-6"
            >
                {/* Sélecteur unique : Semestre 5 / Semestre 6 */}
                <motion.div variants={fadeIn}>
                    <div
                        role="group"
                        aria-label={t("isen3Page.title")}
                        className="grid grid-cols-2 gap-1 rounded-[14px] border border-black/[0.07] bg-mauria-card p-1 shadow-xs dark:border-white/[0.09]"
                    >
                        {([5, 6] as const).map((sem) => {
                            const active = semester === sem;
                            return (
                                <button
                                    key={sem}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => setSemesterChoice(sem)}
                                    className={cn(
                                        "cursor-pointer rounded-[10px] px-3 py-2 text-[13.5px] font-bold transition-colors",
                                        active
                                            ? "bg-mauria-accent text-white shadow-xs"
                                            : "text-muted-foreground hover:text-foreground"
                                    )}
                                >
                                    {t(
                                        sem === 5
                                            ? "isen3Page.semester5"
                                            : "isen3Page.semester6"
                                    )}
                                </button>
                            );
                        })}
                    </div>
                </motion.div>

                {isDemo && (
                    <motion.div variants={fadeIn}>
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/12 px-3 py-2 text-xs font-medium text-amber-800 dark:text-amber-200">
                            <span>{t("isen3Page.demoBanner")}</span>
                            {hasRealData && (
                                <button
                                    type="button"
                                    onClick={() => setDemoChoice(false)}
                                    className="shrink-0 cursor-pointer rounded-lg bg-amber-500/20 px-2 py-1 text-[11px] font-bold hover:bg-amber-500/30"
                                >
                                    {t("isen3Page.backToRealGrades")}
                                </button>
                            )}
                        </div>
                    </motion.div>
                )}

                {showLoading ? (
                    <motion.div variants={fadeIn} className="space-y-3">
                        <Card className="rounded-[18px] border border-black/[0.07] bg-mauria-card shadow-md dark:border-white/[0.09]">
                            <CardContent className="flex items-center justify-between gap-3 p-3.5">
                                <div className="space-y-2">
                                    <Skeleton className="h-3.5 w-32" />
                                    <Skeleton className="h-7 w-28" />
                                </div>
                                <div className="w-28 space-y-2">
                                    <Skeleton className="ml-auto h-4 w-20" />
                                    <Skeleton className="h-1.5 w-full rounded-full" />
                                </div>
                            </CardContent>
                        </Card>
                        <Card className="rounded-[22px] border border-black/[0.07] bg-mauria-card shadow-md dark:border-white/[0.09]">
                            <CardContent className="space-y-3 p-3.5">
                                <Skeleton className="h-5 w-48" />
                                <div className="grid grid-cols-2 gap-2.5">
                                    <Skeleton className="h-16 rounded-2xl" />
                                    <Skeleton className="h-16 rounded-2xl" />
                                </div>
                                <Skeleton className="h-11 w-full rounded-2xl" />
                            </CardContent>
                        </Card>
                    </motion.div>
                ) : (
                    <>
                        {/* Carte Moyenne générale ultra-épurée */}
                        <motion.div variants={fadeIn}>
                            <Card className="overflow-hidden rounded-[18px] border border-black/[0.07] bg-mauria-card shadow-md dark:border-white/[0.09]">
                                <CardContent className="flex items-center justify-between gap-3 px-4 py-3.5">
                                    <div className="min-w-0">
                                        <p className="text-[11.5px] font-semibold text-muted-foreground">
                                            {`${t("isen3Page.generalAverage")} · ${t("isen3Page.semesterShort", { semester })}`}
                                        </p>
                                        <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
                                            {avgDiffers && (
                                                <>
                                                    <span className="text-[15px] font-bold text-mauria-accent">
                                                        {fmt(
                                                            summary.realAverage
                                                        )}
                                                    </span>
                                                    <span className="text-xs text-muted-foreground">
                                                        →
                                                    </span>
                                                </>
                                            )}
                                            <span
                                                className={cn(
                                                    "text-2xl font-extrabold tracking-tight",
                                                    shownAvg === null
                                                        ? "text-muted-foreground"
                                                        : shownAvg >= 10 - 1e-6
                                                          ? "text-emerald-600 dark:text-emerald-400"
                                                          : "text-mauria-accent"
                                                )}
                                            >
                                                {fmt(shownAvg)}
                                            </span>
                                            <span className="text-xs font-semibold text-muted-foreground">
                                                /20
                                            </span>
                                        </div>
                                    </div>

                                    <div className="w-28 shrink-0 text-right tabular-nums">
                                        <p className="mb-1.5 text-[13px] font-bold text-foreground">
                                            {t("isen3Page.ectsOfTotal", {
                                                earned: summary.earnedEctsPredicted,
                                                total: summary.totalEcts,
                                            })}
                                        </p>
                                        <div className="h-1.5 overflow-hidden rounded-full bg-black/[0.07] dark:bg-white/[0.10]">
                                            <div
                                                className="h-full rounded-full bg-emerald-500 transition-[width] duration-200 dark:bg-emerald-400"
                                                style={{
                                                    width: `${ectsPct}%`,
                                                }}
                                            />
                                        </div>
                                    </div>
                                </CardContent>
                                <div className="space-y-3 border-t border-black/[0.07] px-4 py-3 dark:border-white/[0.09]">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        aria-expanded={predictionOpen}
                                        aria-controls={predictionOpen ? "semester-prediction" : undefined}
                                        onClick={() => {
                                            setPredictionScope(predictionOpen ? null : semesterScope);
                                        }}
                                        className="h-10 w-full rounded-[12px] bg-mauria-accent/10 font-bold text-mauria-accent hover:bg-mauria-accent/15 hover:text-mauria-accent"
                                    >
                                        <Target aria-hidden="true" />
                                        {t("isen3Page.predict")}
                                        <ChevronDown
                                            aria-hidden="true"
                                            className={cn(
                                                "transition-transform",
                                                predictionOpen && "rotate-180"
                                            )}
                                        />
                                    </Button>
                                    {predictionOpen && (
                                        <div id="semester-prediction" className="space-y-2">
                                            <div className="flex items-center justify-between gap-2">
                                                <Label htmlFor="semester-target">
                                                    {t("isen3Page.targetLabel")}
                                                </Label>
                                                <div className="flex items-center gap-1 rounded-[12px] bg-black/[0.05] px-2.5 py-2 focus-within:ring-2 focus-within:ring-ring dark:bg-white/[0.08]">
                                                    <LiveGradeInput
                                                        id="semester-target"
                                                        value={semesterTarget}
                                                        onChangeValue={setSemesterTarget}
                                                        className="w-14 bg-transparent text-right font-bold"
                                                    />
                                                    <span className="text-xs text-muted-foreground">/20</span>
                                                </div>
                                            </div>
                                            <p className="text-sm text-muted-foreground" role="status">
                                                {semesterTarget !== null && t(`isen3Page.prediction.${predictionKey}`, {
                                                    target: prediction.target,
                                                    needed: prediction.needed === null
                                                        ? undefined
                                                        : (Math.ceil((prediction.needed - 1e-8) * 100) / 100).toFixed(2),
                                                    pct: Math.round(prediction.remainingWeightPct),
                                                })}
                                            </p>
                                        </div>
                                    )}
                                </div>
                            </Card>
                        </motion.div>

                        {/* Notes Aurion non associées (repliable pour garder la page légère) */}
                        {!isDemo && assignmentRows.length > 0 && (
                            <motion.div variants={fadeIn}>
                                <Card className="overflow-hidden rounded-[18px] border border-black/[0.07] bg-mauria-card shadow-md dark:border-white/[0.09]">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setUnmatchedOpen((v) => !v)
                                        }
                                        aria-expanded={unmatchedOpen}
                                        className="flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-2.5 text-left"
                                    >
                                        <span className="flex items-center gap-2 text-xs font-semibold text-foreground">
                                            <Link2 className="h-3.5 w-3.5 text-mauria-accent" />
                                            {t("isen3Page.unmatched.title", {
                                                count: summary.unmatchedGrades
                                                    .length,
                                            })}
                                        </span>
                                        <ChevronDown
                                            className={cn(
                                                "h-4 w-4 text-muted-foreground transition-transform duration-150",
                                                unmatchedOpen && "rotate-180"
                                            )}
                                        />
                                    </button>
                                    {unmatchedOpen && (
                                        <CardContent className="space-y-2 border-t border-black/[0.07] px-3.5 pb-3 pt-2.5 dark:border-white/[0.08]">
                                            <p className="text-xs text-muted-foreground">
                                                {t(
                                                    "isen3Page.unmatched.description"
                                                )}
                                            </p>
                                            <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                                                {assignmentRows.map((g) => {
                                                    const key =
                                                        getIsen3GradeKey(g);
                                                    const assigned =
                                                        manualAssignments[
                                                            key
                                                        ] ?? "";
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
                                                            <span className="text-sm font-bold text-mauria-accent tabular-nums">
                                                                {g.grade}
                                                            </span>
                                                            <div className="flex w-full items-center gap-1 sm:w-auto">
                                                                <Select
                                                                    value={
                                                                        assigned
                                                                    }
                                                                    onValueChange={(
                                                                        v
                                                                    ) =>
                                                                        handleAssign(
                                                                            g,
                                                                            v
                                                                        )
                                                                    }
                                                                >
                                                                    <SelectTrigger className="h-8 w-full justify-between rounded-md border border-border/50 px-2 text-xs focus:ring-0 focus:ring-offset-0 sm:w-64">
                                                                        <SelectValue
                                                                            placeholder={t(
                                                                                "isen3Page.unmatched.assignPlaceholder"
                                                                            )}
                                                                        />
                                                                    </SelectTrigger>
                                                                    <SelectContent className="text-xs">
                                                                        {slotOptions.map(
                                                                            (
                                                                                o
                                                                            ) => (
                                                                                <SelectItem
                                                                                    key={
                                                                                        o.id
                                                                                    }
                                                                                    value={
                                                                                        o.id
                                                                                    }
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
                                                                        className="h-8 w-8 shrink-0 text-muted-foreground"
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
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </CardContent>
                                    )}
                                </Card>
                            </motion.div>
                        )}

                        {/* Cartes UE */}
                        <motion.div variants={fadeIn}>
                            <Isen3GradesTable
                                key={`${semester}-${track}-${isDemo ? "demo" : "real"}`}
                                ues={summary.ues}
                                ueTargets={ueTargets}
                                onSimulate={handleSimulate}
                                onUeGoalChange={handleUeGoalChange}
                                openIds={openUeIds}
                                onToggleOpen={handleToggleUe}
                            />
                        </motion.div>

                        {/* Actions secondaires & réglages (discrets en bas) */}
                        <motion.div variants={fadeIn} className="space-y-2 pt-1">
                            <div className="flex flex-wrap items-center justify-center gap-2">
                                {hasSimulations && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        onClick={handleReset}
                                        className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                                    >
                                        <RotateCcw className="h-3.5 w-3.5" />
                                        {t("isen3Page.resetSimulations")}
                                    </Button>
                                )}
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    aria-expanded={optionsOpen}
                                    onClick={() => setOptionsOpen((v) => !v)}
                                    className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                                >
                                    <SlidersHorizontal className="h-3.5 w-3.5" />
                                    {t("isen3Page.options")}
                                </Button>
                            </div>

                            {optionsOpen && (
                                <Card className="overflow-hidden rounded-[18px] border border-black/[0.07] bg-mauria-card shadow-md dark:border-white/[0.09]">
                                    <CardContent className="space-y-3 p-3.5">
                                        {/* Parcours */}
                                        <div className="space-y-1.5">
                                            <div className="grid grid-cols-2 gap-1 rounded-xl border border-black/[0.07] bg-black/[0.03] p-1 dark:border-white/[0.08] dark:bg-white/[0.05]">
                                                {(
                                                    [
                                                        {
                                                            value: "prepa",
                                                            label: t(
                                                                "isen3Page.trackPrepa"
                                                            ),
                                                        },
                                                        {
                                                            value: "neo_cpge",
                                                            label: t(
                                                                "isen3Page.trackNeoCpge"
                                                            ),
                                                        },
                                                    ] as const
                                                ).map((item) => {
                                                    const active =
                                                        track === item.value;
                                                    return (
                                                        <button
                                                            key={item.value}
                                                            type="button"
                                                            aria-pressed={
                                                                active
                                                            }
                                                            onClick={() =>
                                                                setStoredTrack(
                                                                    item.value
                                                                )
                                                            }
                                                            className={cn(
                                                                "cursor-pointer rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors",
                                                                active
                                                                    ? "bg-mauria-accent text-white"
                                                                    : "text-muted-foreground hover:text-foreground"
                                                            )}
                                                        >
                                                            {item.label}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                            {!storedTrack &&
                                                detection.detectedTrack && (
                                                    <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                                        <Info className="h-3.5 w-3.5 shrink-0" />
                                                        {t(
                                                            "isen3Page.trackAutoDetected",
                                                            {
                                                                track: t(
                                                                    trackKey
                                                                ),
                                                            }
                                                        )}
                                                    </p>
                                                )}
                                        </div>

                                        {/* Remédiation S5 */}
                                        {semester === 5 && (
                                            <div className="flex items-center justify-between gap-4 border-t border-black/[0.06] pt-2.5 dark:border-white/[0.08]">
                                                <Label
                                                    htmlFor="isen3-remediation"
                                                    className="text-xs font-medium"
                                                >
                                                    {t(
                                                        "isen3Page.includeRemediation"
                                                    )}
                                                </Label>
                                                <Switch
                                                    id="isen3-remediation"
                                                    checked={includeRemediation}
                                                    onCheckedChange={
                                                        setIncludeRemediation
                                                    }
                                                />
                                            </div>
                                        )}

                                        {/* Mode démo */}
                                        <div className="flex items-center justify-between gap-4 border-t border-black/[0.06] pt-2.5 dark:border-white/[0.08]">
                                            <span className="flex items-center gap-1.5 text-xs font-medium">
                                                <FlaskConical className="h-3.5 w-3.5 text-muted-foreground" />
                                                {isDemo
                                                    ? t(
                                                          "isen3Page.demoModeActive"
                                                      )
                                                    : t("isen3Page.demoMode")}
                                            </span>
                                            <Switch
                                                checked={isDemo}
                                                onCheckedChange={(checked) =>
                                                    setDemoChoice(checked)
                                                }
                                            />
                                        </div>
                                    </CardContent>
                                </Card>
                            )}
                        </motion.div>
                    </>
                )}

                <p className="pt-1 text-center text-xs text-muted-foreground">
                    {t("isen3Page.builtBy")}
                </p>
            </motion.div>
        </PullToRefresh>
    );
}
