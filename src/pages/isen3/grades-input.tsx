import { useEffect, useRef, useState } from "react";
import { parseValue } from "@/lib/utils/isen3-grades";
import { cn } from "@/lib/utils/cn";

function clampGrade(value: number): number {
    return Math.min(20, Math.max(0, Math.round(value * 100) / 100));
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

/**
 * Champ numérique 0–20 temps réel : accepte "." et "," sur clavier mobile
 * (iOS/Android), recalcule à chaque frappe sans perdre le focus ni casser la
 * saisie en cours, et reformate proprement sur 2 décimales au blur.
 */
export function LiveGradeInput({
    id,
    value,
    onChangeValue,
    placeholder,
    ariaLabel,
    className,
}: {
    id?: string;
    value: number | null;
    onChangeValue: (value: number | null) => void;
    placeholder?: string;
    ariaLabel?: string;
    className?: string;
}) {
    const [text, setText] = useState<string>(() =>
        value !== null ? value.toFixed(2) : ""
    );
    const focusedRef = useRef(false);

    useEffect(() => {
        if (!focusedRef.current) {
            setText(value !== null ? value.toFixed(2) : "");
        }
    }, [value]);

    return (
        <input
            id={id}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={text}
            placeholder={placeholder}
            aria-label={ariaLabel}
            onFocus={(e) => {
                focusedRef.current = true;
                e.currentTarget.select();
            }}
            onChange={(e) => {
                const sanitized = sanitizeDecimalInput(e.currentTarget.value);
                setText(sanitized);
                const trimmed = sanitized.trim();
                if (trimmed === "") {
                    onChangeValue(null);
                    return;
                }
                const parsed = parseValue(trimmed);
                if (parsed !== null) {
                    onChangeValue(clampGrade(parsed));
                }
            }}
            onBlur={() => {
                focusedRef.current = false;
                const parsed = parseValue(text);
                if (parsed === null) {
                    setText("");
                    if (value !== null) onChangeValue(null);
                    return;
                }
                const clamped = clampGrade(parsed);
                setText(clamped.toFixed(2));
                if (value === null || Math.abs(clamped - value) > 1e-6) {
                    onChangeValue(clamped);
                }
            }}
            onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
            }}
            // text-base (16px) sur mobile évite le zoom automatique d'iOS Safari.
            className={cn(
                "text-base tabular-nums outline-none sm:text-sm",
                className
            )}
        />
    );
}
