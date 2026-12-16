"use client";

import {
    ArrowRight,
    ChevronDown,
    GraduationCap,
    Info,
    Loader2,
    Package,
    TableProperties,
} from "lucide-react";
import { AurionDownState } from "@/components/aurion-down-state";
import { useJuniaStatus } from "@/lib/hooks/use-junia-status";
import { GradeRevealOverlay } from "./reveal/grade-reveal-overlay";
import { BoosterEntryCard } from "./reveal/pokemon/booster-entry-card";
import { BoosterOverlay } from "./reveal/pokemon/booster-overlay";
import { LootboxEntryCard } from "./reveal/lootbox/lootbox-entry-card";
import { LootboxOverlay } from "./reveal/lootbox/lootbox-overlay";
import { GradeCard, GradeCardAnimate, UnopenedGradeCard } from "./grade-card";
import {
    getGrades,
    getGradeBadgeInfoFromCode,
    detectStudentClass,
    isCirClass,
    getGradeSemesters,
    getCurrentSemesterKey,
} from "@/lib/utils/grades";
import {
    computeAverages,
    computeAverageEvolution,
} from "@/lib/utils/grades-averages";
import { AnimatePresence, motion } from "framer-motion";
import { fetchGrades } from "@/lib/api/aurion";
import { useWidgetGradesSync } from "@/lib/native/use-widget-grades-sync";
import { useQuery } from "@tanstack/react-query";
import { PullToRefresh } from "@/components/pull-to-refresh";
import { Grade } from "@/types/aurion";
import {
    Drawer,
    DrawerContent,
    DrawerHeader,
    DrawerTitle,
} from "@/components/ui/drawer";
import { memo, useMemo, useState } from "react";
import { Separator } from "@/components/ui/separator";
import { fadeIn, staggerGroup } from "@/lib/motion";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { format } from "date-fns";
import { getDateLocale } from "@/lib/utils/translations";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { GradePositionSlider } from "./grades-stats";
import { LineChart, Line, CartesianGrid, XAxis, YAxis } from "recharts";
import {
    ChartContainer,
    ChartTooltip,
    ChartConfig,
} from "@/components/ui/chart";
import { useGradeRevealMode } from "@/lib/utils/experimental";
import { useAurionWarm } from "@/lib/hooks/use-aurion-warm";
import { useIsIsen3Student } from "@/lib/hooks/use-isen3-student";
import { useIsDesktop } from "@/hooks/use-desktop";
import { unlockSounds } from "@/lib/utils/sfx";
import {
    getGradeKey,
    openGrade,
    openGrades,
    repackGrade,
    useUnopenedGrades,
} from "@/lib/utils/unopened-grades";
import { CarouselItem, FilterCarousel } from "@/components/filter-carousel";

const AnimatedGradeCard = memo(GradeCardAnimate);
const StaticGradeCard = memo(GradeCard);

function GradesEvolutionTooltip({
    active,
    payload,
    label,
    formatDate,
    t,
}: {
    active?: boolean;
    payload?: Array<{ dataKey: string; value: number; color: string }>;
    label?: string;
    formatDate: (d: string) => string;
    t: (k: string) => string;
}) {
    if (!active || !payload?.length || !label) return null;
    const studentAboveEntry = payload.find(
        (p) => p.dataKey === "studentAbove" && p.value != null
    );
    const studentBelowEntry = payload.find(
        (p) => p.dataKey === "studentBelow" && p.value != null
    );
    const studentEntry = studentAboveEntry ?? studentBelowEntry;
    const cls = payload.find((p) => p.dataKey === "class");
    return (
        <div className="rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl space-y-1">
            <p className="font-medium">{formatDate(label)}</p>
            {studentEntry?.value != null && (
                <div className="flex items-center gap-2">
                    <div
                        className="h-2 w-2 shrink-0 rounded-[2px]"
                        style={{ backgroundColor: studentEntry.color }}
                    />
                    <span className="text-muted-foreground">
                        {t("gradesPage.myAverage")}
                    </span>
                    <span className="ml-auto pl-3 font-mono font-medium tabular-nums">
                        {Number(studentEntry.value).toFixed(2)}
                    </span>
                </div>
            )}
            {cls?.value != null && (
                <div className="flex items-center gap-2">
                    <div
                        className="h-2 w-2 shrink-0 rounded-[2px]"
                        style={{ backgroundColor: cls.color }}
                    />
                    <span className="text-muted-foreground">
                        {t("gradesPage.classAverage")}
                    </span>
                    <span className="ml-auto pl-3 font-mono font-medium tabular-nums">
                        {Number(cls.value).toFixed(2)}
                    </span>
                </div>
            )}
        </div>
    );
}

function splitStudentByComparison(
    data: Array<{ date: string; student: number | null; class: number | null }>
) {
    return data.map((point, i, arr) => {
        const { student } = point;
        const cls = point.class;
        if (student === null)
            return { ...point, studentAbove: null, studentBelow: null };

        const isAbove = cls === null || student >= cls;
        const prev = i > 0 ? arr[i - 1] : null;
        const prevIsAbove =
            prev && prev.student !== null
                ? prev.class === null || prev.student >= prev.class
                : isAbove;
        const isTransition = isAbove !== prevIsAbove;

        return {
            ...point,
            studentAbove:
                isAbove || (!isAbove && isTransition) ? student : null,
            studentBelow:
                !isAbove || (isAbove && isTransition) ? student : null,
        };
    });
}

function GradesEvolutionChart({
    grades,
    subject,
    t,
}: {
    grades: Grade[];
    subject: string | null;
    t: (key: string, opts?: Record<string, string>) => string;
}) {
    const { i18n } = useTranslation();
    const rawData = useMemo(() => computeAverageEvolution(grades), [grades]);
    const data = useMemo(() => splitStudentByComparison(rawData), [rawData]);

    if (data.length < 2) return null;

    const chartConfig: ChartConfig = {
        studentAbove: {
            label: t("gradesPage.myAverage"),
            theme: {
                light: "hsl(142 71% 29%)",
                dark: "hsl(142 69% 52%)",
                oled: "hsl(142 65% 68%)",
            },
        },
        studentBelow: {
            label: t("gradesPage.myAverage"),
            theme: {
                light: "hsl(24 88% 52%)",
                dark: "hsl(24 88% 58%)",
                oled: "hsl(24 88% 58%)",
            },
        },
        class: {
            label: t("gradesPage.classAverage"),
            theme: {
                light: "hsl(210 16% 65%)",
                dark: "hsl(210 16% 55%)",
                oled: "hsl(210 8% 44%)",
            },
        },
    };

    const formatXDate = (dateStr: string) => {
        try {
            return format(
                new Date(dateStr.split("/").reverse().join("-")),
                "d MMM",
                {
                    locale: getDateLocale(i18n.language),
                }
            );
        } catch {
            return dateStr;
        }
    };

    return (
        <div className="pt-2 pb-1 lg:flex lg:h-full lg:flex-col">
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-1.5">
                {subject
                    ? t("gradesPage.averageEvolutionIn", {
                          subject: t(subject),
                      })
                    : t("gradesPage.averageEvolutionGeneral")}
            </p>
            {/* PC: the chart fills its half of the row, never smaller than
                the phone height and never taller than a readable card. */}
            <ChartContainer
                config={chartConfig}
                className="h-36 w-full aspect-auto lg:h-auto lg:min-h-36 lg:max-h-80 lg:flex-1"
            >
                <LineChart
                    data={data}
                    margin={{ top: 4, right: 4, bottom: 0, left: -20 }}
                >
                    <CartesianGrid vertical={false} />
                    <XAxis
                        dataKey="date"
                        tickLine={false}
                        axisLine={false}
                        tickFormatter={formatXDate}
                        tick={{ fontSize: 10 }}
                        interval="preserveStartEnd"
                        minTickGap={30}
                    />
                    <YAxis
                        domain={[0, 20]}
                        tickLine={false}
                        axisLine={false}
                        tick={{ fontSize: 10 }}
                        tickCount={5}
                    />
                    <ChartTooltip
                        content={({ active, payload, label }) => (
                            <GradesEvolutionTooltip
                                active={active}
                                payload={
                                    payload as Array<{
                                        dataKey: string;
                                        value: number;
                                        color: string;
                                    }>
                                }
                                label={label as string}
                                formatDate={formatXDate}
                                t={t}
                            />
                        )}
                    />
                    <Line
                        dataKey="studentAbove"
                        stroke="var(--color-studentAbove)"
                        strokeWidth={2}
                        dot={false}
                        legendType="none"
                    />
                    <Line
                        dataKey="studentBelow"
                        stroke="var(--color-studentBelow)"
                        strokeWidth={2}
                        dot={false}
                        legendType="none"
                    />
                    <Line
                        dataKey="class"
                        stroke="var(--color-class)"
                        strokeWidth={1.5}
                        dot={false}
                        strokeDasharray="4 2"
                        connectNulls
                    />
                </LineChart>
            </ChartContainer>
        </div>
    );
}

function AveragesComparison({
    grades,
    chartGrades,
    subject,
    t,
}: {
    grades: Grade[];
    chartGrades: Grade[];
    subject: string | null;
    t: (key: string, opts?: Record<string, string>) => string;
}) {
    const [expanded, setExpanded] = useState(false);
    const averages = useMemo(() => computeAverages(grades), [grades]);
    const isCir = useMemo(
        () => isCirClass(detectStudentClass(grades)),
        [grades]
    );

    if (averages.overall.student === null && averages.overall.class === null)
        return null;

    const fmt = (v: number | null) => (v !== null ? v.toFixed(2) : "—");
    const diff =
        (averages.overall.student ?? 0) - (averages.overall.class ?? 0);
    const aboveClass = diff > 0;
    const belowClass = diff < 0;

    return (
        <Card className="border-none bg-white shadow-md transition-transform duration-150 hover:-translate-y-0.5 dark:bg-mauria-card overflow-hidden">
            <CardContent className="p-3 space-y-2">
                <button
                    className="w-full flex cursor-pointer items-center justify-between gap-2"
                    onClick={() => setExpanded((v) => !v)}
                >
                    <div className="flex items-center gap-4">
                        <div className="text-left">
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                                {t("gradesPage.myAverage")}
                            </p>
                            <p
                                className={`text-xl font-bold ${aboveClass ? "text-green-700/70 dark:text-green-400/60 oled:text-green-300/65" : belowClass ? "text-amber-700/70 dark:text-amber-400/60 oled:text-amber-400/60" : "text-gray-400 dark:text-gray-500"}`}
                            >
                                {fmt(averages.overall.student)}
                            </p>
                        </div>
                        <Separator orientation="vertical" className="h-8" />
                        <div className="text-left">
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                                {t("gradesPage.classAverage")}
                            </p>
                            <p className="text-xl font-bold text-gray-500 dark:text-gray-400">
                                {fmt(averages.overall.class)}
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400">
                        <span>{t("gradesPage.bySubject")}</span>
                        <ChevronDown
                            className={`h-4 w-4 transition-transform duration-200 ${expanded ? "rotate-180" : ""}`}
                        />
                    </div>
                </button>

                {expanded && (
                    <div className="space-y-1 pt-1">
                        <Separator />
                        {/* PC: the by-subject list keeps the left half and the
                            evolution chart takes the right one, with the same
                            divider and gutter as the home columns. Below `lg`
                            the wrappers are plain blocks that carry the row's
                            own space-y, so the phone stack keeps its spacing
                            exactly (a `contents` wrapper would break space-y's
                            child selector). */}
                        <div className="space-y-1 lg:grid lg:grid-cols-2 lg:items-stretch lg:gap-0 lg:space-y-0 lg:divide-x lg:divide-black/10 lg:dark:divide-white/10 lg:[&>*]:px-8 lg:[&>*:first-child]:pl-0 lg:[&>*:last-child]:pr-0">
                            <div className="space-y-1">
                                {averages.bySubject.map((subject) => {
                                    const d =
                                        (subject.student ?? 0) -
                                        (subject.class ?? 0);
                                    const isAbove =
                                        subject.student !== null && d >= 0;
                                    const isBelow =
                                        subject.student !== null && d < 0;
                                    return (
                                        <div
                                            key={subject.labelKey}
                                            className="flex items-center justify-between py-1"
                                        >
                                            <div className="flex items-baseline gap-1 min-w-0">
                                                <p
                                                    className={`text-sm truncate ${subject.excluded ? "text-gray-300 dark:text-gray-600 line-through" : "text-gray-500 dark:text-gray-400"}`}
                                                >
                                                    {t(subject.labelKey) ||
                                                        subject.labelKey}
                                                </p>
                                                {subject.subjectCoef !== null &&
                                                    !subject.excluded && (
                                                        <span className="text-[10px] font-medium text-gray-400 dark:text-gray-500 shrink-0">
                                                            ×
                                                            {
                                                                subject.subjectCoef
                                                            }
                                                        </span>
                                                    )}
                                                {subject.excluded && (
                                                    <span className="text-[10px] italic text-gray-300 dark:text-gray-600 shrink-0">
                                                        {t(
                                                            "gradesPage.lv2NotCounted"
                                                        )}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-3 text-sm font-medium shrink-0 ml-2">
                                                <span
                                                    className={
                                                        subject.excluded
                                                            ? "text-gray-300 dark:text-gray-600"
                                                            : isAbove
                                                              ? "text-green-700/70 dark:text-green-400/60 oled:text-green-300/65"
                                                              : isBelow
                                                                ? "text-amber-700/70 dark:text-amber-400/60 oled:text-amber-400/60"
                                                                : "text-gray-400 dark:text-gray-500"
                                                    }
                                                >
                                                    {fmt(subject.student)}
                                                </span>
                                                <span className="text-gray-300 dark:text-gray-600">
                                                    /
                                                </span>
                                                <span
                                                    className={
                                                        subject.excluded
                                                            ? "text-gray-300 dark:text-gray-600"
                                                            : "text-gray-500 dark:text-gray-400"
                                                    }
                                                >
                                                    {fmt(subject.class)}
                                                </span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                            <Separator className="mt-2 lg:hidden" />
                            <div className="lg:flex lg:h-full lg:flex-col">
                                <GradesEvolutionChart
                                    grades={chartGrades}
                                    subject={subject}
                                    t={t}
                                />
                            </div>
                        </div>
                    </div>
                )}
                <div className="flex items-start gap-1.5 pt-1">
                    <Info className="h-3 w-3 mt-0.5 shrink-0 text-gray-400 dark:text-gray-500" />
                    <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-tight">
                        {t("gradesPage.averageDisclaimer")}
                    </p>
                </div>
                {isCir && (
                    <Badge
                        variant="secondary"
                        className="px-1.5 py-0 text-[10px] font-semibold"
                    >
                        {t("gradesPage.cirBeta")}
                    </Badge>
                )}
            </CardContent>
        </Card>
    );
}

export function GradesPage() {
    const [selectedGrade, setSelectedGrade] = useState<Grade | null>(null);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [openingGrade, setOpeningGrade] = useState<Grade | null>(null);
    const [boosterOpen, setBoosterOpen] = useState(false);
    const { t, i18n } = useTranslation();
    const [selectedSubject, setSelectedSubject] = useState<string | null>(null);
    // undefined = not chosen yet (falls back to the current semester);
    // null = "All"; string = a specific semester key
    const [semesterChoice, setSemesterChoice] = useState<
        string | null | undefined
    >(undefined);
    const { isWarming } = useAurionWarm();
    const isDesktop = useIsDesktop();
    const navigate = useNavigate();

    const {
        data: grades = [],
        refetch,
        isLoading,
        isFetching,
    } = useQuery<Grade[], Error>({
        queryKey: ["grades"],
        queryFn: async (): Promise<Grade[]> => {
            const res = await fetchGrades();
            // Throw (don't return []) on failure so React Query keeps the
            // cached data instead of wiping it — e.g. a failed
            // refetch-on-focus after the app was backgrounded.
            if (!res?.success) {
                throw new Error("Failed to fetch grades");
            }
            return res.data ?? [];
        },
        enabled: !isWarming,
        staleTime: 1000 * 60 * 5, // 5 min frais
        gcTime: 1000 * 60 * 60 * 24, // 24h cache
        refetchOnWindowFocus: true, // refresh background si focus fenêtre
        placeholderData: (previousData) => previousData,
    });

    const revealMode = useGradeRevealMode();
    const unopenedKeys = useUnopenedGrades();
    const isUnopened = (grade: Grade) =>
        revealMode !== "off" && unopenedKeys.has(getGradeKey(grade));

    const isBusy = isWarming || isLoading || isFetching;
    const aurionDown = useJuniaStatus()?.aurionDown ?? false;

    const handleRefresh = () => {
        void refetch();
    };

    useWidgetGradesSync(grades);

    const semesters = useMemo(() => getGradeSemesters(grades), [grades]);

    const semesterKey = useMemo(() => {
        if (semesterChoice !== undefined) return semesterChoice;
        const current = getCurrentSemesterKey();
        // Default to the current semester, else the most recent one with grades
        if (semesters.some((s) => s.key === current)) return current;
        return semesters[semesters.length - 1]?.key ?? null;
    }, [semesterChoice, semesters]);

    const filteredGrades = useMemo(
        () => getGrades({ semesterKey, grades }),
        [semesterKey, grades]
    );

    const availableSubjects = useMemo(() => {
        const keys = new Set<string>();
        for (const grade of filteredGrades) {
            const info = getGradeBadgeInfoFromCode(grade.code);
            if (info?.labelKey) keys.add(info.labelKey);
        }
        return Array.from(keys).sort();
    }, [filteredGrades]);

    const displayedGrades = useMemo(() => {
        if (!selectedSubject) return filteredGrades;
        return filteredGrades.filter(
            (g) =>
                getGradeBadgeInfoFromCode(g.code)?.labelKey === selectedSubject
        );
    }, [filteredGrades, selectedSubject]);

    // Unopened grades stay out of the averages and the chart
    const openedFilteredGrades = useMemo(
        () =>
            revealMode !== "off"
                ? filteredGrades.filter(
                      (g) => !unopenedKeys.has(getGradeKey(g))
                  )
                : filteredGrades,
        [filteredGrades, revealMode, unopenedKeys]
    );
    const openedDisplayedGrades = useMemo(
        () =>
            revealMode !== "off"
                ? displayedGrades.filter(
                      (g) => !unopenedKeys.has(getGradeKey(g))
                  )
                : displayedGrades,
        [displayedGrades, revealMode, unopenedKeys]
    );

    // Boosters and lootboxes open several grades at once
    const packMode = revealMode === "pokemon" || revealMode === "overwatch";
    // The pack draws from every pending grade, not just the filtered view
    const pendingGrades = useMemo(
        () =>
            packMode
                ? grades.filter((g) => unopenedKeys.has(getGradeKey(g)))
                : [],
        [grades, packMode, unopenedKeys]
    );
    // Pack modes hide the pending grades entirely: they only show up as cards
    const listedGrades = packMode ? openedDisplayedGrades : displayedGrades;

    const hasKnownClass = useMemo(
        () => detectStudentClass(filteredGrades) !== null,
        [filteredGrades]
    );

    // Only ISEN3 / CIR3 / CSI3 students see the ISEN3 tracker entry.
    const isIsen3 = useIsIsen3Student();

    const semesterItems = useMemo<CarouselItem[]>(
        () => [
            { value: null, label: t("common.allSemesters") },
            ...semesters.map((s) => ({
                value: s.key,
                label: t("common.semesterLabel", {
                    sem: s.sem,
                    year: s.yearLabel,
                }),
            })),
        ],
        [semesters, t]
    );

    const subjectItems = useMemo<CarouselItem[]>(
        () => [
            { value: null, label: t("gradesPage.allSubjects") },
            ...availableSubjects.map((s) => ({ value: s, label: t(s) })),
        ],
        [availableSubjects, t]
    );

    // Remounts the results list on every filter change so the entrance
    // animation replays consistently (and not just from the 2nd change on).
    const filterKey = `${semesterKey ?? "all"}|${selectedSubject ?? "all"}`;

    // Only the first cards get the staggered entrance (motion + layout per
    // card, with a delay that grows with the index). Phone animates the eight
    // cards of its first screen; PC lays them out three per row, so the same
    // screenful is eight rows: twenty-four cards, and the cut still falls on a
    // row boundary.
    const animatedCards = isDesktop ? 24 : 8;

    return (
        <PullToRefresh
            onRefresh={handleRefresh}
            className="space-y-4 pt-4"
            isPullable={!isBusy}
            pullingText={t("common.pullToRefresh")}
            refreshingText={t("common.refreshing")}
        >
            <motion.div variants={staggerGroup} initial="hidden" animate="show">
                <motion.div variants={fadeIn} className="space-y-3 mb-4">
                    {semesters.length > 1 && (
                        <FilterCarousel
                            items={semesterItems}
                            selected={semesterKey}
                            onSelect={setSemesterChoice}
                        />
                    )}
                    {availableSubjects.length > 0 && (
                        <FilterCarousel
                            items={subjectItems}
                            selected={selectedSubject}
                            onSelect={setSelectedSubject}
                        />
                    )}
                </motion.div>

                <motion.div variants={fadeIn} className="space-y-3 pb-4">
                    {isIsen3 && (
                        <motion.div variants={fadeIn}>
                            <Card
                                role="button"
                                tabIndex={0}
                                onClick={() => navigate("/isen3")}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        navigate("/isen3");
                                    }
                                }}
                                className="group cursor-pointer border-none bg-white shadow-md transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mauria-purple/60 dark:bg-mauria-card"
                            >
                                <CardContent className="flex items-center gap-3 p-3">
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-mauria-purple/10 text-mauria-purple dark:bg-white/10 dark:text-white">
                                        <TableProperties className="h-5 w-5" />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm font-semibold">
                                            {t("gradesPage.isen3Card.title")}
                                        </p>
                                        <p className="text-xs leading-snug text-muted-foreground">
                                            {t(
                                                "gradesPage.isen3Card.detectedSubtitle"
                                            )}
                                        </p>
                                    </div>
                                    <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                                </CardContent>
                            </Card>
                        </motion.div>
                    )}

                    {filteredGrades.length > 0 && (
                        <motion.div variants={fadeIn}>
                            {hasKnownClass ? (
                                <AveragesComparison
                                    grades={openedFilteredGrades}
                                    chartGrades={openedDisplayedGrades}
                                    subject={selectedSubject}
                                    t={t}
                                />
                            ) : (
                                <Card className="border-none bg-white shadow-md dark:bg-mauria-card overflow-hidden">
                                    <CardContent className="p-3 flex items-start gap-1.5">
                                        <Info className="h-3 w-3 mt-0.5 shrink-0 text-gray-400 dark:text-gray-500" />
                                        <p className="text-[11px] text-gray-400 dark:text-gray-500 leading-tight">
                                            {t(
                                                "gradesPage.averagesNotSupported"
                                            )}
                                        </p>
                                    </CardContent>
                                </Card>
                            )}
                        </motion.div>
                    )}

                    <AnimatePresence mode="wait">
                        {displayedGrades.length === 0 ? (
                            <motion.div
                                key={`empty-${filterKey}`}
                                variants={fadeIn}
                                initial="hidden"
                                animate="show"
                                exit="exit"
                            >
                                <div className="text-center py-12">
                                    <div className="bg-mauria-card rounded-xl shadow-md p-8 max-w-md mx-auto">
                                        {aurionDown && grades.length === 0 ? (
                                            <AurionDownState
                                                message={t(
                                                    "gradesPage.noGradesCached"
                                                )}
                                            />
                                        ) : (
                                            <>
                                                <div className="w-16 h-16 bg-muted-foreground/10 rounded-full flex items-center justify-center mx-auto mb-4">
                                                    {isBusy ? (
                                                        <Loader2 className="w-8 h-8 text-muted-foreground animate-spin" />
                                                    ) : (
                                                        <GraduationCap className="w-8 h-8 text-muted-foreground" />
                                                    )}
                                                </div>
                                                <h3 className="text-lg font-semibold mb-2">
                                                    {isBusy
                                                        ? t("common.loading")
                                                        : t(
                                                              "gradesPage.noGrades"
                                                          )}
                                                </h3>
                                                {!isBusy && (
                                                    <p className="text-muted-foreground">
                                                        {t(
                                                            "gradesPage.noGradesPlaceholder"
                                                        )}
                                                    </p>
                                                )}
                                            </>
                                        )}
                                    </div>
                                </div>
                            </motion.div>
                        ) : (
                            <motion.div
                                key={`list-${filterKey}`}
                                className="space-y-4 lg:grid lg:grid-cols-3 lg:gap-4 lg:space-y-0"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{
                                    opacity: 0,
                                    transition: { duration: 0.15 },
                                }}
                            >
                                <AnimatePresence mode="popLayout">
                                    {revealMode === "pokemon" && (
                                        <BoosterEntryCard
                                            key="booster"
                                            className="lg:col-span-full"
                                            count={pendingGrades.length}
                                            onOpen={() => setBoosterOpen(true)}
                                        />
                                    )}
                                    {revealMode === "overwatch" && (
                                        <LootboxEntryCard
                                            key="lootbox"
                                            className="lg:col-span-full"
                                            count={pendingGrades.length}
                                            onOpen={() => setBoosterOpen(true)}
                                        />
                                    )}
                                    {listedGrades.map((grade, index) =>
                                        isUnopened(grade) &&
                                        (revealMode === "cs2" ||
                                            revealMode === "fdj" ||
                                            revealMode === "slots") ? (
                                            <UnopenedGradeCard
                                                key={index}
                                                index={index}
                                                grade={grade}
                                                mode={revealMode}
                                                onOpen={(grade) => {
                                                    // Audio may only start inside this click
                                                    if (revealMode === "cs2") {
                                                        unlockSounds(
                                                            "cs2Tick",
                                                            "cs2Reveal"
                                                        );
                                                    }
                                                    setOpeningGrade(grade);
                                                }}
                                            />
                                        ) : index < animatedCards ? (
                                            <AnimatedGradeCard
                                                key={index}
                                                index={index}
                                                speed={isDesktop ? 3 : 1}
                                                grade={grade}
                                                onGradeClick={(grade) => {
                                                    setSelectedGrade(grade);
                                                    setDrawerOpen(true);
                                                }}
                                            />
                                        ) : (
                                            <StaticGradeCard
                                                key={index}
                                                grade={grade}
                                                onGradeClick={(grade) => {
                                                    setSelectedGrade(grade);
                                                    setDrawerOpen(true);
                                                }}
                                            />
                                        )
                                    )}
                                </AnimatePresence>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </motion.div>
            </motion.div>
            <GradeRevealOverlay
                grade={openingGrade}
                mode={revealMode}
                onClose={() => {
                    if (openingGrade) openGrade(openingGrade);
                    setOpeningGrade(null);
                }}
            />
            <BoosterOverlay
                open={boosterOpen && revealMode === "pokemon"}
                unopened={pendingGrades}
                onClose={(opened) => {
                    openGrades(opened);
                    setBoosterOpen(false);
                }}
            />
            <LootboxOverlay
                open={boosterOpen && revealMode === "overwatch"}
                unopened={pendingGrades}
                onClose={(opened) => {
                    openGrades(opened);
                    setBoosterOpen(false);
                }}
            />
            <Drawer open={drawerOpen} onOpenChange={setDrawerOpen}>
                <DrawerContent
                    aria-describedby={undefined}
                    className="mx-auto w-full max-w-[960px] bg-card max-h-[85dvh]"
                >
                    <DrawerHeader className="flex shrink-0 flex-row items-center justify-between gap-2 px-6 pt-6 pb-3 text-left">
                        <DrawerTitle className="text-xl font-semibold">
                            {t("gradesPage.details")}
                        </DrawerTitle>
                        {revealMode !== "off" && selectedGrade && (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                title={t("gradesPage.repack")}
                                onClick={() => {
                                    repackGrade(selectedGrade);
                                    setDrawerOpen(false);
                                }}
                                className="shrink-0"
                            >
                                {t("gradesPage.repackButton")}
                                <Package className="h-4 w-4" />
                            </Button>
                        )}
                    </DrawerHeader>
                    {selectedGrade && (
                        <div className="flex-1 min-h-0 space-y-4 overflow-y-auto overscroll-contain touch-pan-y px-6 pb-6">
                            <div>
                                <h3 className="font-semibold text-lg text-foreground">
                                    {selectedGrade.name}
                                </h3>
                                <p className="text-sm text-muted-foreground">
                                    {selectedGrade.code}
                                </p>
                            </div>

                            <div className="grid grid-cols-2 gap-4 ">
                                <div>
                                    <p className="text-sm font-medium">
                                        {t("gradesPage.grade")}
                                    </p>
                                    <p className="text-2xl font-bold">
                                        {selectedGrade.grade}
                                    </p>
                                </div>
                            </div>
                            <GradePositionSlider grade={selectedGrade} />
                            <Separator />

                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <p className="text-sm font-medium">
                                        {t("gradesPage.average")}
                                    </p>
                                    <p>{selectedGrade.average}</p>
                                </div>
                                <div>
                                    <p className="text-sm font-medium">
                                        {t("gradesPage.median")}
                                    </p>
                                    <p>{selectedGrade.median}</p>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <p className="text-sm font-medium">
                                        {t("gradesPage.min")}
                                    </p>
                                    <p>{selectedGrade.min}</p>
                                </div>
                                <div>
                                    <p className="text-sm font-medium">
                                        {t("gradesPage.max")}
                                    </p>
                                    <p>{selectedGrade.max}</p>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <p className="text-sm font-medium">
                                        {t("gradesPage.standardDeviation")}
                                    </p>
                                    <p>{selectedGrade.standardDeviation}</p>
                                </div>
                                <div>
                                    <p className="text-sm font-medium">
                                        {t("gradesPage.coefficient")}
                                    </p>
                                    <p className="text-lg">
                                        {selectedGrade.coefficient}
                                    </p>
                                </div>
                            </div>

                            <div>
                                <p className="text-sm font-medium">
                                    {t("gradesPage.date")}
                                </p>
                                <p>
                                    {selectedGrade.date
                                        ? format(
                                              new Date(
                                                  selectedGrade.date
                                                      .split("/")
                                                      .reverse()
                                                      .join("-")
                                              ),
                                              "EEEE d MMM yyyy",
                                              {
                                                  locale: getDateLocale(
                                                      i18n.language
                                                  ),
                                              }
                                          )
                                        : t("gradesPage.dateNotSpecified")}
                                </p>
                            </div>

                            {selectedGrade.comment && (
                                <div>
                                    <p className="text-sm font-medium">
                                        {t("gradesPage.comment")}
                                    </p>
                                    <p className="text-sm">
                                        {selectedGrade.comment}
                                    </p>
                                </div>
                            )}
                        </div>
                    )}
                </DrawerContent>
            </Drawer>
        </PullToRefresh>
    );
}
