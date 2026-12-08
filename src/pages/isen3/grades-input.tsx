import { CheckCircle2, Target, XCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { parseValue, type TargetPrediction } from "@/lib/utils/isen3-grades";
import { cn } from "@/lib/utils/cn";
import { Input } from "@/components/ui/input";

function clampGrade(value: number): number {
    return Math.min(20, Math.max(0, value));
}

/** Champ de note 0–20 non contrôlé : validé au blur ou sur Entrée. */
export function GradeInput({
    value,
    onCommit,
    placeholder,
    ariaLabel,
    className,
}: {
    value: number | null;
    onCommit: (value: number | null) => void;
    placeholder?: string;
    ariaLabel?: string;
    className?: string;
}) {
    const commit = (raw: string) => {
        const parsed = parseValue(raw);
        const next = parsed === null ? null : clampGrade(parsed);
        if (next !== value) onCommit(next);
    };

    return (
        <Input
            key={value ?? "empty"}
            type="number"
            inputMode="decimal"
            min={0}
            max={20}
            step={0.25}
            defaultValue={value ?? ""}
            placeholder={placeholder}
            aria-label={ariaLabel}
            onBlur={(e) => commit(e.currentTarget.value)}
            onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
            }}
            // Champ : fond plein et bordure effacée. Les boutons de la page
            // gardent une bordure (variant outline) — c'est ce qui distingue
            // « on clique » de « on tape dedans ». text-base sur mobile : iOS
            // zoome la page entière sur un champ de moins de 16px au focus.
            className={cn(
                "h-8 w-20 border-transparent bg-muted/60 px-2 text-base tabular-nums hover:bg-muted focus-visible:ring-2 focus-visible:ring-mauria-purple/40 focus-visible:ring-offset-0 md:text-sm [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
                className
            )}
        />
    );
}

/** Verdict d'une prédiction d'objectif (UE ou semestre). */
export function PredictionHint({
    prediction,
    className,
}: {
    prediction: TargetPrediction;
    className?: string;
}) {
    const { t } = useTranslation();
    const pct = Math.round(prediction.remainingWeightPct);
    const needed = prediction.needed ?? 0;

    let text: string;
    let tone: string;
    let Icon = Target;
    switch (prediction.status) {
        case "already_secured":
            text = t("isen3Page.prediction.alreadySecured", {
                target: prediction.target,
            });
            tone =
                "text-green-700/70 dark:text-green-400/60 oled:text-green-300/65";
            Icon = CheckCircle2;
            break;
        case "achievable":
            text = t("isen3Page.prediction.achievable", {
                needed: needed.toFixed(2),
                pct,
            });
            tone = "text-muted-foreground";
            break;
        case "impossible":
            text = t("isen3Page.prediction.impossible", {
                needed: needed.toFixed(2),
                pct,
            });
            tone =
                "text-amber-700/70 dark:text-amber-400/60 oled:text-amber-400/60";
            Icon = XCircle;
            break;
        default:
            text = t("isen3Page.prediction.noRemaining");
            tone = "text-muted-foreground";
    }

    return (
        <div
            className={cn("flex items-start gap-1.5 text-xs", tone, className)}
        >
            <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="leading-snug">{text}</span>
        </div>
    );
}
