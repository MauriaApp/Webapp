import { moduleGoal } from "@/lib/utils/module-goal";
import { useState } from "react";
import { motion } from "framer-motion";
import { ChevronDown, Lock, Pencil, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Isen3EvalType } from "@/lib/data/isen3-curriculum";
import {
    parseValue,
    type EvaluatedModule,
    type EvaluatedSlot,
    type EvaluatedUe,
} from "@/lib/utils/isen3-grades";
import { fadeIn, staggerGroup } from "@/lib/motion";
import { cn } from "@/lib/utils/cn";
import { Card } from "@/components/ui/card";
import { LiveGradeInput } from "./grades-input";

const QUICK_GRADES = [8, 10, 12, 14, 16];

function clampGrade(value: number): number {
    return Math.min(20, Math.max(0, Math.round(value * 100) / 100));
}

function fmt(value: number | null | undefined): string {
    return value !== null && value !== undefined ? value.toFixed(2) : "—";
}

function isGradedModule(mod: EvaluatedModule): boolean {
    return (
        !mod.module.ungraded &&
        mod.module.weightInUe > 0 &&
        mod.module.evals.length > 0
    );
}

function getShortEvalKey(
    type: Isen3EvalType,
    allTypes: Isen3EvalType[]
): string {
    if (type === "TP1" && !allTypes.includes("TP2")) return "TP";
    if (type === "CC1" && !allTypes.includes("CC2")) return "CC";
    return type;
}

function slotGridClass(count: number): string {
    if (count <= 1) return "grid-cols-1 max-w-[175px] mx-auto";
    if (count === 2) return "grid-cols-2";
    if (count === 3) return "grid-cols-3";
    return "grid-cols-2";
}

function hasRemainingSlots(ue: EvaluatedUe): boolean {
    return ue.modules.some(
        (m) => isGradedModule(m) && m.slots.some((s) => s.realAverage === null)
    );
}
function ModuleGoal({
    mod,
    apply,
}: {
    mod: EvaluatedModule;
    apply: (id: string, value: number) => void;
}) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const [raw, setRaw] = useState("10");
    const [offsets, setOffsets] = useState<Record<string, number>>({});
    const pending = mod.slots.filter((s) => s.realAverage === null);
    if (!pending.length) return null;
    const target = Number(raw.replace(",", "."));
    const result =
        /^\d{1,2}([.,]\d{0,2})?$/.test(raw) && target <= 20
            ? moduleGoal(mod.slots, target, offsets)
            : null;
    const grades = result?.grades;
    return (
        <div className="mb-2 text-xs">
            <button
                type="button"
                aria-expanded={open}
                className="rounded-full bg-mauria-accent/10 px-3 py-1.5 font-semibold text-mauria-accent"
                onClick={() => setOpen(!open)}
            >
                {t("isen3Page.goal.title")}
            </button>
            {open && (
                <div className="mt-2 space-y-2 rounded-xl bg-black/[0.04] p-3 dark:bg-white/[0.06]">
                    <label className="flex items-center justify-between gap-2 font-semibold">
                        {t("isen3Page.goal.target")}
                        <input
                            className="w-16 rounded-lg bg-background p-2 text-center"
                            inputMode="decimal"
                            value={raw}
                            onChange={(e) => setRaw(e.target.value)}
                        />
                    </label>
                    {pending.length > 1 && (
                        <p className="text-muted-foreground">
                            {t("isen3Page.goal.hint")}
                        </p>
                    )}
                    {pending.map(({ slot }) => (
                        <label
                            key={slot.id}
                            className="flex items-center justify-between gap-2"
                        >
                            {t(
                                `isen3Page.evalShortTypes.${getShortEvalKey(
                                    slot.type,
                                    mod.slots.map((s) => s.slot.type)
                                )}`
                            )}
                            {pending.length > 1 && (
                                <select
                                    className="rounded-lg bg-background p-1.5"
                                    value={offsets[slot.id] ?? 0}
                                    onChange={(e) =>
                                        setOffsets({
                                            ...offsets,
                                            [slot.id]: Number(e.target.value),
                                        })
                                    }
                                >
                                    <option value={2}>
                                        {t("isen3Page.goal.easy")}
                                    </option>
                                    <option value={0}>
                                        {t("isen3Page.goal.medium")}
                                    </option>
                                    <option value={-2}>
                                        {t("isen3Page.goal.hard")}
                                    </option>
                                </select>
                            )}
                            <strong className="tabular-nums">
                                {fmt(grades?.[slot.id])}
                            </strong>
                        </label>
                    ))}
                    {grades ? (
                        <button
                            type="button"
                            className="w-full rounded-lg bg-mauria-accent py-2 font-bold text-white"
                            onClick={() => {
                                Object.entries(grades).forEach(([id, value]) =>
                                    apply(id, value)
                                );
                                setOpen(false);
                            }}
                        >
                            {t("isen3Page.goal.apply")}
                        </button>
                    ) : (
                        <p role="status">
                            {result
                                ? t("isen3Page.goal.max", {
                                      max: fmt(result.maximum),
                                  })
                                : t("isen3Page.goal.invalid")}
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}

// ---------------------------------------------------------------------------
// Bloc module (Matière + double pilule + grille de tuiles + tiroir inline)
// ---------------------------------------------------------------------------

function ModuleSection({
    mod,
    activeSlotId,
    inspectedRealSlotId,
    onSelectSimSlot,
    onSelectRealSlot,
    onCloseDrawer,
    onSimulate,
}: {
    mod: EvaluatedModule;
    activeSlotId: string | null;
    inspectedRealSlotId: string | null;
    onSelectSimSlot: (slot: EvaluatedSlot) => void;
    onSelectRealSlot: (slotId: string) => void;
    onCloseDrawer: () => void;
    onSimulate: (slotId: string, value: number | null) => void;
}) {
    const { t } = useTranslation();
    const graded = isGradedModule(mod);

    if (!graded) {
        return (
            <div className="flex items-center justify-between gap-2 border-t border-black/[0.08] pt-3 first:border-t-0 first:pt-1 dark:border-white/[0.09]">
                <h4 className="text-sm font-semibold text-foreground/80">
                    {t(`isen3Page.modules.${mod.module.id}`)}
                </h4>
                <span className="shrink-0 rounded-full bg-black/[0.05] px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground dark:bg-white/[0.08]">
                    {t("isen3Page.table.ungraded")}
                </span>
            </div>
        );
    }

    const allTypes = mod.slots.map((s) => s.slot.type);
    const editingSlot = mod.slots.find(
        (s) => s.slot.id === activeSlotId && s.realAverage === null
    );
    const inspectedSlot = mod.slots.find(
        (s) => s.slot.id === inspectedRealSlotId && s.realAverage !== null
    );

    const realColor =
        mod.realAverage === null
            ? "text-muted-foreground"
            : "text-mauria-accent";
    const predColor =
        mod.predictedAverage === null
            ? "text-muted-foreground"
            : mod.predictedAverage >= 10 - 1e-6
              ? "text-emerald-600 dark:text-emerald-400"
              : "text-mauria-accent";

    return (
        <div className="border-t border-black/[0.08] pt-3 first:border-t-0 first:pt-1 dark:border-white/[0.09]">
            <div className="mb-2.5 flex items-baseline justify-between gap-2">
                <h4 className="text-sm font-bold leading-snug text-foreground underline decoration-foreground/20 underline-offset-4">
                    {t(`isen3Page.modules.${mod.module.id}`)}
                </h4>
                <span className="shrink-0 whitespace-nowrap text-[11px] font-bold text-muted-foreground">
                    {t("isen3Page.moduleWeightUe", {
                        weight: mod.module.weightInUe,
                    })}
                </span>
            </div>

            <ModuleGoal mod={mod} apply={onSimulate} />
            {/* Double pilule : Moyenne matière / Moyenne prévue */}
            <div className="mb-2.5 grid grid-cols-2 gap-2">
                <div className="rounded-[14px] border border-black/[0.08] bg-black/[0.035] px-2 py-2 text-center dark:border-white/[0.09] dark:bg-white/[0.07]">
                    <div className="mb-0.5 text-[10.5px] font-semibold text-muted-foreground underline decoration-foreground/15 underline-offset-2">
                        {t("isen3Page.moduleAverage")}
                    </div>
                    <div
                        className={cn(
                            "text-[17px] font-extrabold tracking-tight tabular-nums",
                            realColor
                        )}
                    >
                        {fmt(mod.realAverage)}
                    </div>
                </div>
                <div className="rounded-[14px] border border-black/[0.08] bg-black/[0.035] px-2 py-2 text-center dark:border-white/[0.09] dark:bg-white/[0.07]">
                    <div className="mb-0.5 text-[10.5px] font-semibold text-muted-foreground underline decoration-foreground/15 underline-offset-2">
                        {t("isen3Page.modulePredicted")}
                    </div>
                    <div
                        className={cn(
                            "text-[17px] font-extrabold tracking-tight tabular-nums",
                            predColor
                        )}
                    >
                        {fmt(mod.predictedAverage)}
                    </div>
                </div>
            </div>

            {/* Grille de tuiles tactiles */}
            <div className={cn("grid gap-2", slotGridClass(mod.slots.length))}>
                {mod.slots.map((slot) => {
                    const shortKey = getShortEvalKey(slot.slot.type, allTypes);
                    const shortLabel = t(
                        `isen3Page.evalShortTypes.${shortKey}`
                    );

                    if (slot.realAverage !== null) {
                        const isInspected =
                            slot.slot.id === inspectedRealSlotId;
                        return (
                            <button
                                key={slot.slot.id}
                                type="button"
                                onClick={() => onSelectRealSlot(slot.slot.id)}
                                className={cn(
                                    "relative flex min-h-[78px] cursor-pointer flex-col items-center justify-center rounded-2xl border px-1.5 py-2.5 text-center transition-all active:scale-[0.97]",
                                    "border-black/[0.08] bg-black/[0.035] shadow-xs dark:border-white/[0.09] dark:bg-white/[0.07]",
                                    isInspected &&
                                        "border-2 border-mauria-accent ring-[3px] ring-mauria-accent/20"
                                )}
                            >
                                <span
                                    className="absolute right-1.5 top-1.5 text-muted-foreground/80"
                                    title={t(
                                        "isen3Page.tile.aurionGradeTooltip"
                                    )}
                                >
                                    <Lock className="h-2.5 w-2.5" />
                                </span>
                                <span className="mb-1 inline-flex border-b-[1.5px] border-foreground/20 pb-0.5 text-[11px] font-extrabold uppercase tracking-wide text-foreground">
                                    {shortLabel}
                                </span>
                                <span className="text-xl font-extrabold leading-tight tracking-tight text-mauria-accent tabular-nums">
                                    {fmt(slot.realAverage)}
                                </span>
                                <span className="mt-1 text-[10px] font-semibold text-muted-foreground tabular-nums">
                                    {`${slot.slot.weight}% · ${t("isen3Page.tile.aurion")}`}
                                </span>
                            </button>
                        );
                    }

                    const isSim =
                        slot.isSimulated && slot.simulatedValue !== null;
                    const isEditing = slot.slot.id === activeSlotId;

                    return (
                        <button
                            key={slot.slot.id}
                            type="button"
                            onClick={() => onSelectSimSlot(slot)}
                            className={cn(
                                "relative flex min-h-[78px] cursor-pointer flex-col items-center justify-center rounded-2xl px-1.5 py-2.5 text-center transition-all active:scale-[0.97]",
                                isSim
                                    ? "border-[1.5px] border-violet-500/70 bg-violet-500/10 dark:border-violet-400/75 dark:bg-violet-400/15"
                                    : "border-[1.5px] border-dashed border-violet-500/45 bg-transparent hover:bg-violet-500/10 dark:border-violet-400/55 dark:hover:bg-violet-400/12",
                                isEditing &&
                                    "border-2 border-solid border-mauria-accent ring-[3px] ring-mauria-accent/20"
                            )}
                        >
                            <span
                                className="absolute right-1.5 top-1.5 text-violet-600 dark:text-violet-300"
                                title={t("isen3Page.tile.simulateTooltip")}
                            >
                                <Pencil className="h-2.5 w-2.5" />
                            </span>
                            <span className="mb-1 inline-flex border-b-[1.5px] border-foreground/20 pb-0.5 text-[11px] font-extrabold uppercase tracking-wide text-foreground">
                                {shortLabel}
                            </span>
                            {isSim ? (
                                <>
                                    <span className="text-xl font-extrabold leading-tight tracking-tight text-violet-600 tabular-nums dark:text-violet-300">
                                        {fmt(slot.simulatedValue)}
                                    </span>
                                    <span className="mt-1 text-[10px] font-semibold text-muted-foreground tabular-nums">
                                        {`${slot.slot.weight}% · ${t("isen3Page.tile.simulated")}`}
                                    </span>
                                </>
                            ) : (
                                <>
                                    <span className="py-0.5 text-[12.5px] font-bold text-violet-600 dark:text-violet-300">
                                        {t("isen3Page.table.simPlaceholder")}
                                    </span>
                                    <span className="mt-1 text-[10px] font-semibold text-muted-foreground tabular-nums">
                                        {`${slot.slot.weight}% · ${t("isen3Page.tile.upcoming")}`}
                                    </span>
                                </>
                            )}
                        </button>
                    );
                })}
            </div>

            {/* Tiroir d'édition inline pour une épreuve simulée */}
            {editingSlot && (
                <div className="mt-2.5 rounded-2xl border-[1.5px] border-mauria-accent bg-black/[0.04] p-3 dark:bg-black/25">
                    <div className="mb-2 flex items-center justify-between gap-2">
                        <div className="min-w-0 truncate text-xs font-bold text-foreground">
                            {t(
                                `isen3Page.evalShortTypes.${getShortEvalKey(editingSlot.slot.type, allTypes)}`
                            )}{" "}
                            <span className="font-medium text-muted-foreground">
                                {`· ${t(`isen3Page.evalTypes.${editingSlot.slot.type}`)} (${editingSlot.slot.weight}%)`}
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={onCloseDrawer}
                            aria-label={t("isen3Page.tile.close")}
                            className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-lg bg-black/[0.06] text-muted-foreground hover:text-foreground dark:bg-white/[0.10]"
                        >
                            <X className="h-3.5 w-3.5" />
                        </button>
                    </div>

                    <div className="mb-2.5 flex items-center gap-2">
                        <button
                            type="button"
                            aria-label={t("isen3Page.tile.decrease")}
                            onClick={() =>
                                onSimulate(
                                    editingSlot.slot.id,
                                    clampGrade(
                                        (editingSlot.simulatedValue ?? 10) - 0.5
                                    )
                                )
                            }
                            className="h-9 w-9 shrink-0 cursor-pointer rounded-[10px] border border-black/[0.08] bg-mauria-card text-lg font-bold text-foreground active:scale-95 dark:border-white/[0.10] dark:bg-white/[0.08]"
                        >
                            −
                        </button>
                        <input
                            type="range"
                            min={0}
                            max={20}
                            step={0.25}
                            value={editingSlot.simulatedValue ?? 12}
                            aria-label={t(
                                `isen3Page.evalTypes.${editingSlot.slot.type}`
                            )}
                            onTouchStart={(e) => e.stopPropagation()}
                            onTouchMove={(e) => e.stopPropagation()}
                            onChange={(e) =>
                                onSimulate(
                                    editingSlot.slot.id,
                                    clampGrade(parseFloat(e.target.value))
                                )
                            }
                            className="h-2 min-w-0 flex-1 cursor-pointer accent-mauria-accent"
                        />
                        <button
                            type="button"
                            aria-label={t("isen3Page.tile.increase")}
                            onClick={() =>
                                onSimulate(
                                    editingSlot.slot.id,
                                    clampGrade(
                                        (editingSlot.simulatedValue ?? 10) + 0.5
                                    )
                                )
                            }
                            className="h-9 w-9 shrink-0 cursor-pointer rounded-[10px] border border-black/[0.08] bg-mauria-card text-lg font-bold text-foreground active:scale-95 dark:border-white/[0.10] dark:bg-white/[0.08]"
                        >
                            +
                        </button>
                        <LiveGradeInput
                            value={editingSlot.simulatedValue}
                            onChangeValue={(v) =>
                                onSimulate(editingSlot.slot.id, v)
                            }
                            placeholder="—"
                            ariaLabel={t(
                                `isen3Page.evalTypes.${editingSlot.slot.type}`
                            )}
                            className="h-9 w-16 rounded-[10px] border-[1.5px] border-black/[0.10] bg-mauria-card px-1 text-center font-extrabold text-foreground focus:border-mauria-accent dark:border-white/[0.12]"
                        />
                    </div>

                    <div className="flex items-center gap-1.5">
                        {QUICK_GRADES.map((v) => {
                            const active =
                                editingSlot.simulatedValue !== null &&
                                Math.abs(editingSlot.simulatedValue - v) <
                                    0.001;
                            return (
                                <button
                                    key={v}
                                    type="button"
                                    onClick={() =>
                                        onSimulate(editingSlot.slot.id, v)
                                    }
                                    className={cn(
                                        "h-7 flex-1 cursor-pointer rounded-[9px] border text-xs font-bold tabular-nums transition-colors",
                                        active
                                            ? "border-mauria-accent bg-mauria-accent text-white"
                                            : "border-black/[0.08] bg-mauria-card text-foreground hover:border-mauria-accent/50 dark:border-white/[0.10] dark:bg-white/[0.08]"
                                    )}
                                >
                                    {v}
                                </button>
                            );
                        })}
                        <button
                            type="button"
                            onClick={() => {
                                onSimulate(editingSlot.slot.id, null);
                                onCloseDrawer();
                            }}
                            className="h-7 shrink-0 cursor-pointer rounded-[9px] border border-destructive/40 bg-destructive/10 px-2.5 text-[11px] font-bold text-destructive hover:bg-destructive/15"
                        >
                            {t("isen3Page.tile.clear")}
                        </button>
                    </div>
                </div>
            )}

            {/* Détail inline des vraies notes Aurion rattachées */}
            {inspectedSlot && (
                <div className="mt-2 rounded-xl border border-black/[0.08] bg-black/[0.04] px-3 py-2 text-xs text-muted-foreground dark:border-white/[0.09] dark:bg-black/25">
                    <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1.5">
                            {inspectedSlot.matchedGrades.map((g) => {
                                const promoVal = parseValue(g.average);
                                return (
                                    <div
                                        key={`${g.date}|${g.code}|${g.name}`}
                                        className="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-black/[0.06] pb-1.5 last:border-b-0 last:pb-0 dark:border-white/[0.07]"
                                    >
                                        <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                                            <Lock className="h-3 w-3 shrink-0 text-muted-foreground" />
                                            <span>{g.name}</span>
                                        </span>
                                        {g.date && <span>({g.date})</span>}
                                        {inspectedSlot.matchedGrades.length >
                                            1 && (
                                            <span className="font-bold text-mauria-accent tabular-nums">
                                                {g.grade}
                                                {g.coefficient
                                                    ? ` ×${g.coefficient}`
                                                    : ""}
                                            </span>
                                        )}
                                        {promoVal !== null && (
                                            <span className="tabular-nums">
                                                ·{" "}
                                                {t(
                                                    "isen3Page.table.classAvgShort",
                                                    { avg: promoVal.toFixed(2) }
                                                )}
                                            </span>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                        <button
                            type="button"
                            onClick={onCloseDrawer}
                            aria-label={t("isen3Page.tile.close")}
                            className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-lg bg-black/[0.06] text-muted-foreground hover:text-foreground dark:bg-white/[0.10]"
                        >
                            <X className="h-3.5 w-3.5" />
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}

// ---------------------------------------------------------------------------
// Carte UE (Accordéon + 2 KPI + Quelle moyenne vises-tu ? + Modules)
// ---------------------------------------------------------------------------

function UeCard({
    ue,
    isOpen,
    onToggle,
    ueTarget,
    activeSlotId,
    inspectedRealSlotId,
    onSelectSimSlot,
    onSelectRealSlot,
    onCloseDrawer,
    onSimulate,
    onUeGoalChange,
}: {
    ue: EvaluatedUe;
    isOpen: boolean;
    onToggle: () => void;
    ueTarget: number | null;
    activeSlotId: string | null;
    inspectedRealSlotId: string | null;
    onSelectSimSlot: (slot: EvaluatedSlot) => void;
    onSelectRealSlot: (slotId: string) => void;
    onCloseDrawer: () => void;
    onSimulate: (slotId: string, value: number | null) => void;
    onUeGoalChange: (ue: EvaluatedUe, goal: number | null) => void;
}) {
    const { t } = useTranslation();

    const threshold = ueTarget ?? 10;
    const isImpossible =
        ueTarget !== null &&
        ue.predictedAverage !== null &&
        ue.predictedAverage < ueTarget - 0.02;

    const realColor =
        ue.realAverage === null
            ? "text-muted-foreground"
            : "text-mauria-accent";
    const predColor =
        ue.predictedAverage === null
            ? "text-muted-foreground"
            : ue.predictedAverage >= threshold - 1e-6
              ? "text-emerald-600 dark:text-emerald-400"
              : "text-mauria-accent";

    const statusBadge = (() => {
        if (ue.ue.ects === 0) return null;
        if (ue.predictedAverage === null) {
            return {
                label: t("isen3Page.status.pending"),
                cls: "bg-black/[0.05] text-muted-foreground dark:bg-white/[0.08]",
            };
        }
        if (ue.predictedStatus === "validated") {
            return {
                label: t("isen3Page.status.validated"),
                cls: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
            };
        }
        if (
            ue.predictedStatus === "at_risk" ||
            ue.predictedAverage < 10 - 1e-6
        ) {
            return {
                label: t("isen3Page.status.atRisk"),
                cls: "bg-mauria-accent/15 text-mauria-accent",
            };
        }
        return {
            label: t("isen3Page.status.inProgress"),
            cls: "bg-black/[0.05] text-muted-foreground dark:bg-white/[0.08]",
        };
    })();

    const collapsedDiffers =
        ue.realAverage !== null &&
        ue.predictedAverage !== null &&
        Math.abs(ue.predictedAverage - ue.realAverage) > 0.005;

    const collapsedValue = ue.predictedAverage ?? ue.realAverage;
    const collapsedValueColor =
        collapsedValue === null
            ? "text-muted-foreground"
            : collapsedValue >= 10 - 1e-6
              ? "text-emerald-600 dark:text-emerald-400"
              : "text-mauria-accent";

    const showGoalBar = ue.ue.ects > 0 && hasRemainingSlots(ue);

    return (
        <Card
            className={cn(
                "overflow-hidden border border-black/[0.07] bg-mauria-card shadow-md transition-all dark:border-white/[0.09]",
                isOpen ? "rounded-[22px] p-3.5" : "rounded-[18px] px-3.5 py-3"
            )}
        >
            <button
                type="button"
                onClick={onToggle}
                aria-expanded={isOpen}
                className="flex w-full cursor-pointer flex-col gap-1 text-left"
            >
                <div className="flex w-full items-center justify-between gap-2.5">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold text-muted-foreground">
                            {ue.ue.code}
                        </span>
                        {ue.ue.ects > 0 && (
                            <span className="rounded-full bg-black/[0.05] px-2 py-0.5 text-[10.5px] font-bold text-muted-foreground dark:bg-white/[0.08]">
                                {t("isen3Page.ectsBadge", {
                                    count: ue.ue.ects,
                                })}
                            </span>
                        )}
                        {statusBadge && (
                            <span
                                className={cn(
                                    "rounded-full px-2 py-0.5 text-[10.5px] font-bold",
                                    statusBadge.cls
                                )}
                            >
                                {statusBadge.label}
                            </span>
                        )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                        {!isOpen && (
                            <div className="flex items-baseline gap-1 text-[15px] font-extrabold tabular-nums">
                                {collapsedDiffers && (
                                    <span className="text-xs font-semibold text-muted-foreground">
                                        {`${fmt(ue.realAverage)} →`}
                                    </span>
                                )}
                                <span className={collapsedValueColor}>
                                    {fmt(collapsedValue)}
                                </span>
                            </div>
                        )}
                        <span className="grid h-6.5 w-6.5 place-items-center rounded-lg bg-black/[0.05] text-muted-foreground dark:bg-white/[0.08]">
                            <ChevronDown
                                className={cn(
                                    "h-3.5 w-3.5 transition-transform duration-150",
                                    !isOpen && "-rotate-90"
                                )}
                            />
                        </span>
                    </div>
                </div>

                <h3
                    className={cn(
                        "font-extrabold leading-snug tracking-tight text-foreground",
                        isOpen ? "text-[17px]" : "text-[14.5px]"
                    )}
                >
                    {t(`isen3Page.ues.${ue.ue.id}`)}
                </h3>
            </button>

            {isOpen && (
                <div className="mt-3.5 flex flex-col gap-3">
                    {/* Double bloc KPI : Moyenne actuelle / Moyenne prévisionnelle */}
                    <div className="grid grid-cols-2 gap-2.5">
                        <div className="rounded-[18px] border border-black/[0.08] bg-black/[0.035] px-2.5 py-3 text-center dark:border-white/[0.09] dark:bg-white/[0.07]">
                            <div className="mb-1 text-[11px] font-bold text-foreground/80 underline decoration-foreground/20 underline-offset-4">
                                {t("isen3Page.currentAverage")}
                            </div>
                            <div
                                className={cn(
                                    "text-[26px] font-extrabold leading-none tracking-tight tabular-nums",
                                    realColor
                                )}
                            >
                                {fmt(ue.realAverage)}
                            </div>
                        </div>
                        <div className="rounded-[18px] border border-black/[0.08] bg-black/[0.035] px-2.5 py-3 text-center dark:border-white/[0.09] dark:bg-white/[0.07]">
                            <div className="mb-1 text-[11px] font-bold text-foreground/80 underline decoration-foreground/20 underline-offset-4">
                                {t("isen3Page.predictedAverage")}
                            </div>
                            <div
                                className={cn(
                                    "text-[26px] font-extrabold leading-none tracking-tight tabular-nums",
                                    predColor
                                )}
                            >
                                {fmt(ue.predictedAverage)}
                            </div>
                        </div>
                    </div>

                    {/* Barre unique : Quelle moyenne vises-tu ? */}
                    {showGoalBar && (
                        <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-black/[0.08] bg-black/[0.035] px-3 py-2 dark:border-white/[0.09] dark:bg-white/[0.07]">
                            <label
                                htmlFor={`goal-${ue.ue.id}`}
                                className="text-[13px] font-bold text-foreground"
                            >
                                {t("isen3Page.goalQuestion")}
                            </label>
                            <div
                                className={cn(
                                    "flex items-center gap-1 rounded-xl border-[1.5px] bg-mauria-card px-2.5 py-1 transition-colors focus-within:border-mauria-accent focus-within:ring-2 focus-within:ring-mauria-accent/20",
                                    isImpossible
                                        ? "border-destructive text-destructive"
                                        : "border-black/[0.10] dark:border-white/[0.12]"
                                )}
                            >
                                <LiveGradeInput
                                    id={`goal-${ue.ue.id}`}
                                    value={ueTarget}
                                    onChangeValue={(v) => onUeGoalChange(ue, v)}
                                    placeholder="10.00"
                                    ariaLabel={t("isen3Page.goalQuestion")}
                                    className={cn(
                                        "w-12 bg-transparent text-right font-extrabold",
                                        isImpossible
                                            ? "text-destructive"
                                            : "text-foreground"
                                    )}
                                />
                                <span className="text-xs font-bold text-muted-foreground">
                                    /20
                                </span>
                            </div>
                        </div>
                    )}

                    {/* Modules */}
                    <div className="mt-0.5 flex flex-col gap-3.5">
                        {ue.modules.map((mod) => (
                            <ModuleSection
                                key={mod.module.id}
                                mod={mod}
                                activeSlotId={activeSlotId}
                                inspectedRealSlotId={inspectedRealSlotId}
                                onSelectSimSlot={onSelectSimSlot}
                                onSelectRealSlot={onSelectRealSlot}
                                onCloseDrawer={onCloseDrawer}
                                onSimulate={onSimulate}
                            />
                        ))}
                    </div>
                </div>
            )}
        </Card>
    );
}

// ---------------------------------------------------------------------------
// Liste des UE du semestre
// ---------------------------------------------------------------------------

export type Isen3GradesTableProps = {
    ues: EvaluatedUe[];
    ueTargets: Record<string, number>;
    onSimulate: (slotId: string, value: number | null) => void;
    onUeGoalChange: (ue: EvaluatedUe, goal: number | null) => void;
    /** Owned by the page so a remount does not reopen a card. */
    openIds: Record<string, boolean>;
    onToggleOpen: (ueId: string) => void;
};

export function Isen3GradesTable({
    ues,
    ueTargets,
    onSimulate,
    onUeGoalChange,
    openIds,
    onToggleOpen,
}: Isen3GradesTableProps) {
    const sorted = [...ues].sort((a, b) =>
        a.ue.code.localeCompare(b.ue.code, undefined, { numeric: true })
    );

    const [activeSlotId, setActiveSlotId] = useState<string | null>(null);
    const [inspectedRealSlotId, setInspectedRealSlotId] = useState<
        string | null
    >(null);

    const handleSelectSimSlot = (slot: EvaluatedSlot) => {
        setInspectedRealSlotId(null);
        const next = activeSlotId === slot.slot.id ? null : slot.slot.id;
        setActiveSlotId(next);
        if (next && slot.simulatedValue === null) {
            onSimulate(slot.slot.id, 12);
        }
    };

    const handleSelectRealSlot = (slotId: string) => {
        setActiveSlotId(null);
        setInspectedRealSlotId((prev) => (prev === slotId ? null : slotId));
    };

    const handleCloseDrawer = () => {
        setActiveSlotId(null);
        setInspectedRealSlotId(null);
    };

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
                        isOpen={Boolean(openIds[ue.ue.id])}
                        onToggle={() => onToggleOpen(ue.ue.id)}
                        ueTarget={ueTargets[ue.ue.id] ?? null}
                        activeSlotId={activeSlotId}
                        inspectedRealSlotId={inspectedRealSlotId}
                        onSelectSimSlot={handleSelectSimSlot}
                        onSelectRealSlot={handleSelectRealSlot}
                        onCloseDrawer={handleCloseDrawer}
                        onSimulate={onSimulate}
                        onUeGoalChange={onUeGoalChange}
                    />
                </motion.div>
            ))}
        </motion.div>
    );
}
