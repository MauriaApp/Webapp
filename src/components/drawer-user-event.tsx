import { FormEvent, useEffect, useState } from "react";
import {
    addHours,
    addMinutes,
    differenceInMinutes,
    endOfDay,
    isSameDay,
    min,
    startOfDay,
    startOfHour,
} from "date-fns";
import { MapPin } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { Button } from "./ui/button";
import {
    Drawer,
    DrawerContent,
    DrawerDescription,
    DrawerFooter,
    DrawerHeader,
    DrawerTitle,
} from "./ui/drawer";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import { ChipButton, DayChips, TimeField } from "./date-time-fields";
import { atTime, toTime, useHour12 } from "@/lib/utils/date-time";
import { saveUserEventToLocalStorage } from "@/lib/utils/planning";
import { UserEvent } from "@/types/data";

const DURATIONS = [30, 60, 90, 120];

const formatDuration = (minutes: number) => {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    if (hours === 0) return `${rest} min`;
    return rest === 0 ? `${hours} h` : `${hours} h ${rest}`;
};

/** The next full hour, for an hour: what a new event most often is. */
const defaultSlot = () => {
    const start = startOfHour(addHours(new Date(), 1));
    return { start, end: addHours(start, 1) };
};

export type UserEventSlot = { start: Date; end: Date };

export function DrawerUserEvent({
    open,
    onOpenChange,
    userEvent,
    slot,
    onSaved,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** The event being edited; a new one is created when absent. */
    userEvent?: UserEvent | null;
    /** Time range to prefill a new event with, e.g. a calendar selection. */
    slot?: UserEventSlot | null;
    onSaved: () => void;
}) {
    const { t } = useTranslation();
    const isEdit = Boolean(userEvent);

    const [title, setTitle] = useState("");
    const [location, setLocation] = useState("");
    const [notes, setNotes] = useState("");
    const [day, setDay] = useState(() => startOfDay(new Date()));
    const [startTime, setStartTime] = useState("");
    const [endTime, setEndTime] = useState("");
    const hour12 = useHour12();

    // Reset the form each time the drawer opens, from the edited event, the
    // selected slot or the next full hour.
    useEffect(() => {
        if (!open) return;
        const range = userEvent
            ? { start: new Date(userEvent.start), end: new Date(userEvent.end) }
            : (slot ?? defaultSlot());
        setTitle(userEvent?.title ?? "");
        setLocation(userEvent?.location ?? "");
        setNotes(userEvent?.notes ?? "");
        setDay(startOfDay(range.start));
        setStartTime(toTime(range.start));
        // A selection ending at midnight belongs to the day it started on.
        setEndTime(
            isSameDay(range.start, range.end) ? toTime(range.end) : "23:59"
        );
    }, [open, userEvent, slot]);

    const start = atTime(day, startTime);
    const end = atTime(day, endTime);
    const duration = differenceInMinutes(end, start);
    const timesValid = Boolean(startTime && endTime) && duration > 0;
    const canSubmit = title.trim() !== "" && timesValid;

    // Moving the start keeps the duration, like any calendar app does.
    const handleStartChange = (value: string) => {
        if (value && duration > 0) {
            const shifted = addMinutes(atTime(day, value), duration);
            setEndTime(toTime(min([shifted, endOfDay(day)])));
        }
        setStartTime(value);
    };

    const handleDuration = (minutes: number) => {
        setEndTime(toTime(min([addMinutes(start, minutes), endOfDay(day)])));
    };

    const handleSubmit = (e: FormEvent) => {
        e.preventDefault();
        if (!canSubmit) return;

        saveUserEventToLocalStorage({
            userEvent: {
                id: userEvent?.id ?? crypto.randomUUID(),
                title: title.trim(),
                location: location.trim() || undefined,
                notes: notes.trim() || undefined,
                start: start.toISOString(),
                end: end.toISOString(),
                allDay: false,
                editable: false,
                className: "est-perso",
            },
        });
        toast.success(
            t(
                isEdit
                    ? "schedulePage.userEvents.updated"
                    : "schedulePage.userEvents.added"
            ),
            { duration: 3000 }
        );
        onSaved();
        onOpenChange(false);
    };

    return (
        <Drawer open={open} onOpenChange={onOpenChange}>
            <DrawerContent
                className="mx-auto w-full max-w-[960px] bg-card max-h-[85dvh]"
                // Only a blank creation form carries a description: the hint.
                {...((isEdit || slot) && { "aria-describedby": undefined })}
            >
                <DrawerHeader className="shrink-0 px-6 pt-6 pb-3 text-left">
                    <DrawerTitle className="text-xl font-semibold">
                        {t(
                            isEdit
                                ? "schedulePage.userEvents.editTitle"
                                : "schedulePage.userEvents.addTitle"
                        )}
                    </DrawerTitle>
                    {/* Pointless when the form already opened on a slot: the
                        user just made the gesture the hint describes. */}
                    {!isEdit && !slot && (
                        <DrawerDescription>
                            {t("schedulePage.userEvents.hint")}
                        </DrawerDescription>
                    )}
                </DrawerHeader>

                <form
                    id="user-event-form"
                    onSubmit={handleSubmit}
                    className="flex-1 min-h-0 space-y-4 overflow-y-auto overscroll-contain touch-pan-y px-6 pb-6"
                >
                    <div className="space-y-2">
                        <Label htmlFor="user-event-title">
                            {t("schedulePage.userEvents.title")}
                        </Label>
                        <Input
                            id="user-event-title"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            placeholder={t(
                                "schedulePage.userEvents.titlePlaceholder"
                            )}
                            maxLength={80}
                            enterKeyHint="next"
                        />
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="user-event-location">
                            {t("schedulePage.userEvents.location")}
                        </Label>
                        <div className="relative">
                            <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                            <Input
                                id="user-event-location"
                                className="pl-9"
                                value={location}
                                onChange={(e) => setLocation(e.target.value)}
                                placeholder={t(
                                    "schedulePage.userEvents.optional"
                                )}
                                maxLength={80}
                            />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <Label>{t("schedulePage.userEvents.date")}</Label>
                        <DayChips day={day} onChange={setDay} />
                    </div>

                    <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-2">
                                <Label htmlFor="user-event-start">
                                    {t("schedulePage.userEvents.start")}
                                </Label>
                                <TimeField
                                    id="user-event-start"
                                    value={startTime}
                                    hour12={hour12}
                                    onChange={handleStartChange}
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="user-event-end">
                                    {t("schedulePage.userEvents.end")}
                                </Label>
                                <TimeField
                                    id="user-event-end"
                                    value={endTime}
                                    hour12={hour12}
                                    invalid={!timesValid}
                                    onChange={setEndTime}
                                />
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-2 pt-1">
                            {DURATIONS.map((minutes) => (
                                <ChipButton
                                    key={minutes}
                                    active={duration === minutes}
                                    onClick={() => handleDuration(minutes)}
                                    disabled={!startTime}
                                >
                                    {formatDuration(minutes)}
                                </ChipButton>
                            ))}
                        </div>
                        {!timesValid && startTime && endTime && (
                            <p className="text-sm text-destructive">
                                {t("schedulePage.userEvents.endBeforeStart")}
                            </p>
                        )}
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="user-event-notes">
                            {t("schedulePage.userEvents.notes")}
                        </Label>
                        <Textarea
                            id="user-event-notes"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder={t("schedulePage.userEvents.optional")}
                            rows={2}
                            maxLength={500}
                        />
                    </div>

                </form>

                <DrawerFooter className="shrink-0 border-t border-border px-6 pt-4 pb-4">
                    <Button
                        type="submit"
                        form="user-event-form"
                        className="w-full"
                        disabled={!canSubmit}
                    >
                        {t(
                            isEdit
                                ? "schedulePage.userEvents.save"
                                : "schedulePage.userEvents.create"
                        )}
                    </Button>
                </DrawerFooter>
            </DrawerContent>
        </Drawer>
    );
}
