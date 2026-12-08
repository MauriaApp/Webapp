import { motion } from "framer-motion";
import { Sparkles, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Grade } from "@/types/aurion";
import type {
    EvaluatedModule,
    EvaluatedSlot,
    EvaluatedUe,
} from "@/lib/utils/isen3-grades";
import { fadeIn, staggerGroup } from "@/lib/motion";
import { cn } from "@/lib/utils/cn";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover";
import { parseValue } from "@/lib/utils/isen3-grades";
import { GradeInput, PredictionHint } from "./grades-input";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const DEFAULT_UE_TARGET = 10;

function fmt(value: number | null | undefined): string {
    return value !== null && value !== undefined ? value.toFixed(2) : "—";
}

/** Moyenne de classe des notes Aurion rattachées à une épreuve. */
function classAverageOf(grades: Grade[]): number | null {
    const values = grades
        .map((g) => parseValue(g.average))
        .filter((v): v is number => v !== null);
    if (values.length === 0) return null;
    return values.reduce((a, b) => a + b, 0) / values.length;
}

function gradeColor(value: number | null): string {
    if (value === null) return "text-muted-foreground";
    return value >= 10
        ? "text-green-700/70 dark:text-green-400/60 oled:text-green-300/65"
        : "text-amber-700/70 dark:text-amber-400/60 oled:text-amber-400/60";
}

function isGradedModule(mod: EvaluatedModule): boolean {
    return (
        !mod.module.ungraded &&
        mod.module.weightInUe > 0 &&
        mod.module.evals.length > 0
    );
}

// ---------------------------------------------------------------------------
// Cellule d'épreuve
// ---------------------------------------------------------------------------

function SlotDetails({ grades }: { grades: Grade[] }) {
    const { t } = useTranslation();

    return (
        <PopoverContent className="w-72 space-y-2 p-3" align="start">
            {grades.map((g) => (
                <div
                    key={`${g.date}|${g.code}|${g.name}`}
                    className="space-y-0.5 border-b pb-2 last:border-0 last:pb-0"
                >
                    <p className="text-sm font-medium leading-tight">
                        {g.name}
                    </p>
                    <p className="break-all text-[10px] text-muted-foreground">
                        {g.code}
                    </p>
                    <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">{g.date}</span>
                        <span className="font-semibold tabular-nums">
                            {g.grade}
                            {g.coefficient ? ` ×${g.coefficient}` : ""}
                        </span>
                    </div>
                    {g.average && (
                        <p className="text-[10px] text-muted-foreground">
                            {t("isen3Page.table.classAvgShort", {
                                avg: g.average,
                            })}
                        </p>
                    )}
                </div>
            ))}
        </PopoverContent>
    );
}

function SlotCell({
    slot,
    graded,
    onSimulate,
}: {
    slot: EvaluatedSlot;
    graded: boolean;
    onSimulate: (slotId: string, value: number | null) => void;
}) {
    const { t } = useTranslation();
    const classAvg = classAverageOf(slot.matchedGrades);
    const evalLabel = t(`isen3Page.evalTypes.${slot.slot.type}`);

    return (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="shrink-0 text-xs text-muted-foreground">
                {`${evalLabel} ${slot.slot.weight}%`}
            </span>

            {slot.realAverage !== null && (
                <Popover>
                    <PopoverTrigger asChild>
                        <button
                            type="button"
                            className="flex cursor-pointer items-center gap-1.5 rounded-md px-1 py-0.5 hover:bg-muted"
                        >
                            <span
                                className={cn(
                                    "text-sm font-bold tabular-nums",
                                    gradeColor(slot.realAverage)
                                )}
                            >
                                {fmt(slot.realAverage)}
                            </span>
                            {classAvg !== null && (
                                <span className="text-[10px] tabular-nums text-muted-foreground">
                                    {t("isen3Page.table.classAvgShort", {
                                        avg: classAvg.toFixed(2),
                                    })}
                                </span>
                            )}
                        </button>
                    </PopoverTrigger>
                    <SlotDetails grades={slot.matchedGrades} />
                </Popover>
            )}

            {slot.realAverage === null && graded && (
                <div className="flex items-center gap-1">
                    <GradeInput
                        value={slot.simulatedValue}
                        onCommit={(v) => onSimulate(slot.slot.id, v)}
                        placeholder={t("isen3Page.table.simPlaceholder")}
                        ariaLabel={evalLabel}
                        className={
                            slot.isSimulated
                                ? "bg-primary/15 text-primary"
                                : undefined
                        }
                    />
                    {slot.isSimulated && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-muted-foreground"
                            aria-label={t("isen3Page.table.clearSim")}
                            title={t("isen3Page.table.clearSim")}
                            onClick={() => onSimulate(slot.slot.id, null)}
                        >
                            <X className="h-3.5! w-3.5!" />
                        </Button>
                    )}
                </div>
            )}
        </div>
    );
}

// ---------------------------------------------------------------------------
// Ligne de module
// ---------------------------------------------------------------------------

function ModuleRow({
    mod,
    onSimulate,
}: {
    mod: EvaluatedModule;
    onSimulate: (slotId: string, value: number | null) => void;
}) {
    const { t } = useTranslation();
    const graded = isGradedModule(mod);
    const differs =
        mod.predictedAverage !== null &&
        (mod.realAverage === null ||
            Math.abs(mod.predictedAverage - mod.realAverage) > 0.005);

    return (
        <div className="space-y-1.5 border-t pt-2 first:border-t-0 first:pt-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <p className="min-w-0 basis-full text-sm font-medium sm:basis-auto sm:flex-1">
                    {t(`isen3Page.modules.${mod.module.id}`)}
                </p>
                <span className="text-[11px] text-muted-foreground">
                    {graded
                        ? `${mod.module.weightInUe}%`
                        : t("isen3Page.table.ungraded")}
                </span>
                <span className="whitespace-nowrap text-sm tabular-nums">
                    <span className={gradeColor(mod.realAverage)}>
                        {fmt(mod.realAverage)}
                    </span>
                    <span className="mx-1 text-muted-foreground">→</span>
                    <span
                        className={
                            differs
                                ? "font-bold text-primary"
                                : "text-muted-foreground"
                        }
                    >
                        {fmt(mod.predictedAverage)}
                    </span>
                </span>
            </div>
            {mod.slots.length > 0 && (
                <div className="space-y-1.5">
                    {mod.slots.map((slot) => (
                        <SlotCell
                            key={slot.slot.id}
                            slot={slot}
                            graded={graded}
                            onSimulate={onSimulate}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}

// ---------------------------------------------------------------------------
// Carte d'UE
// ---------------------------------------------------------------------------

function AverageBlock({
    label,
    value,
}: {
    label: string;
    value: number | null;
}) {
    return (
        <div className="text-right">
            <p className="text-[11px] text-muted-foreground">{label}</p>
            <p
                className={cn(
                    "text-lg font-bold tabular-nums",
                    gradeColor(value)
                )}
            >
                {fmt(value)}
            </p>
        </div>
    );
}

function UeCard({
    ue,
    ueTarget,
    onSimulate,
    onApplyTarget,
    onUeTargetChange,
}: {
    ue: EvaluatedUe;
    ueTarget: number;
    onSimulate: (slotId: string, value: number | null) => void;
    onApplyTarget: (ue: EvaluatedUe) => void;
    onUeTargetChange: (ueId: string, target: number | null) => void;
}) {
    const { t } = useTranslation();
    const prediction = ue.predictionForTarget;
    const canApply =
        prediction.needed !== null &&
        (prediction.status === "achievable" ||
            prediction.status === "impossible");

    return (
        <Card className="overflow-hidden border-none bg-white shadow-md dark:bg-mauria-card">
            <CardContent className="space-y-3 p-3">
                {/* En-tête d'UE */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            <span className="font-semibold">{ue.ue.code}</span>
                            <span>
                                {t("isen3Page.ectsBadge", {
                                    count: ue.ue.ects,
                                })}
                            </span>
                        </div>
                        <h3 className="text-base font-semibold leading-tight">
                            {t(`isen3Page.ues.${ue.ue.id}`)}
                        </h3>
                    </div>

                    <div className="flex w-full items-center justify-between gap-4 sm:w-auto sm:justify-start">
                        <AverageBlock
                            label={t("isen3Page.realAverage")}
                            value={ue.realAverage}
                        />
                        <AverageBlock
                            label={t("isen3Page.predictedAverage")}
                            value={ue.predictedAverage}
                        />
                    </div>
                </div>

                {/* Prédiction d'UE */}
                <div className="flex flex-wrap items-center gap-2">
                    <PredictionHint
                        prediction={prediction}
                        className="min-w-0 basis-full sm:basis-auto sm:flex-1"
                    />
                    <div className="flex items-center gap-1.5">
                        <span className="text-[11px] text-muted-foreground">
                            {t("isen3Page.ueTargetLabel")}
                        </span>
                        <GradeInput
                            value={ueTarget}
                            onCommit={(v) => onUeTargetChange(ue.ue.id, v)}
                            ariaLabel={t("isen3Page.ueTargetLabel")}
                            className="w-16"
                        />
                    </div>
                    {canApply && (
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => onApplyTarget(ue)}
                        >
                            <Sparkles />
                            {t("isen3Page.table.applyTarget", {
                                target: ueTarget,
                            })}
                        </Button>
                    )}
                </div>

                {/* Modules */}
                <div className="space-y-2">
                    {ue.modules.map((mod) => (
                        <ModuleRow
                            key={mod.module.id}
                            mod={mod}
                            onSimulate={onSimulate}
                        />
                    ))}
                </div>
            </CardContent>
        </Card>
    );
}

// ---------------------------------------------------------------------------
// Cartes de toutes les UE du semestre
// ---------------------------------------------------------------------------

export type Isen3GradesTableProps = {
    ues: EvaluatedUe[];
    ueTargets: Record<string, number>;
    onSimulate: (slotId: string, value: number | null) => void;
    onApplyTarget: (ue: EvaluatedUe) => void;
    onUeTargetChange: (ueId: string, target: number | null) => void;
};

export function Isen3GradesTable({
    ues,
    ueTargets,
    onSimulate,
    onApplyTarget,
    onUeTargetChange,
}: Isen3GradesTableProps) {
    // Ordre officiel : UE1.5.0 (remédiation) puis UE1.5.1 → UE1.5.6, etc.
    const sorted = [...ues].sort((a, b) =>
        a.ue.code.localeCompare(b.ue.code, undefined, { numeric: true })
    );

    return (
        <motion.div
            variants={staggerGroup}
            initial="hidden"
            animate="show"
            className="space-y-3"
        >
            {sorted.map((ue) => (
                <motion.div key={ue.ue.id} variants={fadeIn}>
                    <UeCard
                        ue={ue}
                        ueTarget={ueTargets[ue.ue.id] ?? DEFAULT_UE_TARGET}
                        onSimulate={onSimulate}
                        onApplyTarget={onApplyTarget}
                        onUeTargetChange={onUeTargetChange}
                    />
                </motion.div>
            ))}
        </motion.div>
    );
}
