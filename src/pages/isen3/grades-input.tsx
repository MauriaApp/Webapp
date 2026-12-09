import { CheckCircle2, Target, XCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { parseValue, type TargetPrediction } from "@/lib/utils/isen3-grades";
import { cn } from "@/lib/utils/cn";
import { Input } from "@/components/ui/input";

function clampGrade(value: number): number {
    return Math.min(20, Math.max(0, value));
}

function sanitizeDecimalInput(raw: string): string {
    const cleaned = raw.replace(/[^0-9.,]/g, "");
    const firstSep = cleaned.search(/[.,]/);
    if (firstSep === -1) return cleaned;
    return (
        cleaned.slice(0, firstSep + 1) +
        cleaned.slice(firstSep + 1).replace(/[.,]/g, "")
    );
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
    const commit = (input: HTMLInputElement) => {
        const parsed = parseValue(input.value);
        const next = parsed === null ? null : clampGrade(parsed);
        input.value = next === null ? "" : String(next);
        if (next !== value) onCommit(next);
    };

    return (
        <Input
            key={value ?? "empty"}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            defaultValue={value ?? ""}
            placeholder={placeholder}
            aria-label={ariaLabel}
            onChange={(e) => {
                const sanitized = sanitizeDecimalInput(e.currentTarget.value);
                if (sanitized !== e.currentTarget.value) {
                    e.currentTarget.value = sanitized;
                }
            }}
            onBlur={(e) => commit(e.currentTarget)}
            onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
            }}
            // Champ : fond plein et bordure effacée. Les boutons de la page
            // gardent une bordure (variant outline) — c'est ce qui distingue
            // « on clique » de « on tape dedans ». text-base sur mobile : iOS
            // zoome la page entière sur un champ de moins de 16px au focus.
            // type="text" + inputMode="decimal" évite les blocages de "." et ","
            // des claviers mobiles (Android/iOS) sur <input type="number">.
            className={cn(
                "h-8 w-20 border-transparent bg-muted/60 px-2 text-base tabular-nums hover:bg-muted focus-visible:ring-2 focus-visible:ring-mauria-purple/40 focus-visible:ring-offset-0 md:text-sm",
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
