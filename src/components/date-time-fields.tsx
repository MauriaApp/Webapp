import { ComponentProps, useRef, type ReactNode } from "react";
import {
    addDays,
    format,
    isToday,
    isTomorrow,
    parse,
    startOfDay,
} from "date-fns";
import { CalendarDays } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button } from "./ui/button";
import { cn } from "@/lib/utils/cn";
import { getDateLocale } from "@/lib/utils/translations";
import { formatTime } from "@/lib/utils/date-time";

// Shared by the personal event and task forms.

export const ChipButton = ({
    active,
    className,
    ...props
}: ComponentProps<typeof Button> & { active: boolean }) => (
    <Button
        type="button"
        size="sm"
        variant={active ? "default" : "outline"}
        className={cn("rounded-full", className)}
        aria-pressed={active}
        {...props}
    />
);

/** Today / Tomorrow, plus any other day from the OS date picker. */
export const DayChips = ({
    day,
    onChange,
    extra,
}: {
    day: Date;
    onChange: (day: Date) => void;
    /** Rendered at the end of the row, e.g. the next-lesson shortcut. */
    extra?: ReactNode;
}) => {
    const { t, i18n } = useTranslation();
    const locale = getDateLocale(i18n.language);
    const dateInput = useRef<HTMLInputElement>(null);
    const isOtherDay = !isToday(day) && !isTomorrow(day);
    const isoDay = format(day, "yyyy-MM-dd");

    // The calendar itself is the OS one: it is what a thumb can actually hit.
    // Touch devices open it by themselves on tap; desktop browsers only open
    // it from the icon, hence the explicit request.
    const openPicker = () => {
        if (window.matchMedia("(pointer: coarse)").matches) return;
        try {
            dateInput.current?.showPicker();
        } catch {
            dateInput.current?.focus();
        }
    };

    return (
        <div className="flex flex-wrap items-center gap-2">
            <ChipButton
                active={isToday(day)}
                onClick={() => onChange(startOfDay(new Date()))}
            >
                {t("dateTimeFields.today")}
            </ChipButton>
            <ChipButton
                active={isTomorrow(day)}
                onClick={() => onChange(startOfDay(addDays(new Date(), 1)))}
            >
                {t("dateTimeFields.tomorrow")}
            </ChipButton>
            <div className="relative">
                {/* Decorative: the date input laid over it is the control. */}
                <ChipButton
                    active={isOtherDay}
                    tabIndex={-1}
                    aria-hidden="true"
                    className="pointer-events-none"
                >
                    <CalendarDays className="h-4 w-4" />
                    {isOtherDay
                        ? format(day, "EEE d MMM", { locale })
                        : t("dateTimeFields.otherDate")}
                </ChipButton>
                <input
                    ref={dateInput}
                    type="date"
                    value={isoDay}
                    aria-label={t("dateTimeFields.otherDate")}
                    onClick={openPicker}
                    onChange={(e) => {
                        // Clearing the OS field must not blank the chip.
                        if (!e.target.value) {
                            e.target.value = isoDay;
                            return;
                        }
                        onChange(
                            parse(e.target.value, "yyyy-MM-dd", new Date())
                        );
                    }}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
            </div>
            {extra}
        </div>
    );
};

/**
 * Shows a time in the app's language, but hands the picking itself to the OS:
 * the native picker is the one a thumb can hit on Android.
 */
export const TimeField = ({
    value,
    hour12,
    invalid = false,
    onChange,
    ...props
}: Omit<ComponentProps<"input">, "type" | "value" | "onChange"> & {
    value: string;
    hour12: boolean;
    invalid?: boolean;
    onChange: (time: string) => void;
}) => {
    const input = useRef<HTMLInputElement>(null);

    // Touch devices open the picker on tap; desktop browsers only open it
    // from the icon, hence the explicit request.
    const openPicker = () => {
        if (window.matchMedia("(pointer: coarse)").matches) return;
        try {
            input.current?.showPicker();
        } catch {
            input.current?.focus();
        }
    };

    return (
        <div className="relative">
            {/* Decorative: the time input laid over it is the control. */}
            <Button
                type="button"
                variant="outline"
                tabIndex={-1}
                aria-hidden="true"
                className={cn(
                    "pointer-events-none w-full text-base tabular-nums",
                    invalid && "border-destructive text-destructive"
                )}
            >
                {formatTime(value, hour12)}
            </Button>
            <input
                {...props}
                ref={input}
                type="time"
                value={value}
                aria-invalid={invalid}
                onClick={openPicker}
                onChange={(e) => {
                    // Clearing the OS field must not blank the label.
                    if (!e.target.value) {
                        e.target.value = value;
                        return;
                    }
                    onChange(e.target.value);
                }}
                // No step: the default accepts every minute, so values like
                // 23:59 or 08:15 never mismatch and block the form on submit.
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
        </div>
    );
};
