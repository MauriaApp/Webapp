import { useEffect, useState } from "react";

import { format } from "date-fns";

import type { EventRef } from "@/lib/api/aurion";
import { Lesson } from "@/types/aurion";
import { isRoomLine, parseRoomRangeLine } from "./exam-rooms";
import { parseFromTitle, toDate } from "./home";
import { getFromStorage, saveToStorage } from "./storage";

export const EXTRA_TIME_STORAGE_KEY = "mauria-extra-time";

const EXTRA_TIME_EVENT = "mauria-extra-time-change";

// Off by default: only students granted "tiers temps" turn it on.
export const readExtraTimeEnabled = (): boolean => {
    if (typeof window === "undefined") {
        return false;
    }

    return getFromStorage(EXTRA_TIME_STORAGE_KEY) === "true";
};

export const setExtraTimeEnabled = (enabled: boolean) => {
    if (typeof window === "undefined") {
        return;
    }

    saveToStorage(EXTRA_TIME_STORAGE_KEY, String(enabled));
    window.dispatchEvent(new Event(EXTRA_TIME_EVENT));
};

export const useExtraTimeEnabled = (): boolean => {
    const [enabled, setEnabled] = useState<boolean>(readExtraTimeEnabled);

    useEffect(() => {
        const handler = () => setEnabled(readExtraTimeEnabled());

        window.addEventListener(EXTRA_TIME_EVENT, handler);
        window.addEventListener("storage", handler);

        return () => {
            window.removeEventListener(EXTRA_TIME_EVENT, handler);
            window.removeEventListener("storage", handler);
        };
    }, []);

    return enabled;
};

// The type codes of a majorable exam. "DS" covers DS/DS_SURV, but Aurion
// labels some exams EXAM/EXAM_SURV — same beast, same treatment.
const isExam = (lesson: Lesson) =>
    /^(DS|EXAM)/i.test(parseFromTitle(lesson).type) ||
    /^(DS|EXAM)/i.test(lesson.className);

// Aurion embeds the exact tiers-temps slot in the note field of an exam the
// school already granted it to ("Horaire TT: 7h30-10h10", "TT : 7H30-10H10",
// "horaire tiers-temps: 08h40-10h00 en salle IC2 C350" — the word, its
// spelling and the spacing all vary). The event's own times stay nominal
// (9:00-10:20) while the TT student actually sits it 8:40-10:00: the granted
// slot is the real one, shifted earlier rather than simply running longer.
// Minutes are optional in case Aurion spells a round hour ("7h30-10h").
const TT_NOTE = /(?:horaire\s+)?(?:tt|tiers[\s-]*temps)\s*:/i;

const TT_SCHEDULE =
    /(?:horaire\s+)?(?:tt|tiers[\s-]*temps)\s*:\s*(\d{1,2})\s*h\s*(\d{2})?\s*-\s*(\d{1,2})\s*h\s*(\d{2})?(?:\s+en\s+salle\s+([^\s,;]+(?:\s+[^\s,;]+)?))?/i;

// The same note carries the room the TT student sits the exam in, when it
// differs from the nominal one ("Salle TT : A903, IC2, 41 Bvd Vauban",
// "Salle TT + Prénom NOM : C350, IC2, 41 bvd Vauban"). The capture stops at
// the next field so a flattened title still parses. The "… en salle X" shape
// rides along with the schedule itself (see TT_SCHEDULE), so both sources
// feed withTtRoom.
const TT_ROOM =
    /\bsalle\s+(?:tt|tiers[\s-]*temps)\b[^:\n]*:\s*(.+?)(?=\s+horaire\s+tt\b|\n|$)/i;

const TIME_RANGE = /^\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}$/;

// Swap the nominal room for the TT one in the title: every reader
// (parseFromTitle, the calendar, the drawer) then shows the right room. The
// "Salle " prefix puts it back in the shape formatLessonLocation expects
// ("Salle A903, IC2, …" → "IC2 A903").
const withTtRoom = (lesson: Lesson, ttRoom?: string): string => {
    const room = (ttRoom ?? TT_ROOM.exec(lesson.title)?.[1])?.trim();
    if (!room) return lesson.title;

    const prefixedRoom = /^(?:salle|amphi)\b/i.test(room)
        ? room
        : `Salle ${room}`;

    // Like the schedule, this must not depend on the title having real line
    // breaks: flattened, the nominal room is everything before the TT note.
    if (!lesson.title.includes("\n")) {
        const at = lesson.title.search(TT_NOTE);
        return at === -1
            ? lesson.title
            : `${prefixedRoom} ${lesson.title.slice(at)}`;
    }

    const lines = lesson.title.split("\n");
    const trimmed = lines.map((line) => line.trim());
    const timeIndex = trimmed.findIndex((line) => TIME_RANGE.test(line));
    const typeIndex = timeIndex === -1 ? lines.length - 2 : timeIndex - 1;
    if (typeIndex < 2) return lesson.title;

    // Keep exam instructions and TT schedule in the leading block, dropping
    // nominal room / alphabetical-split lines and the redundant "Salle TT"
    // line so parseFromTitle picks the TT room cleanly and surfaces the rest
    // under Notes.
    const leading = lines.slice(0, typeIndex - 1);
    const tail = lines.slice(typeIndex - 1);
    const keptLeading = leading.filter((line) => {
        const t = line.trim();
        if (!t) return false;
        if (parseRoomRangeLine(t)) return false;
        if (isRoomLine(t)) return false;
        if (TT_ROOM.test(t)) return false;
        return true;
    });

    return [prefixedRoom, ...keptLeading, ...tail].join("\n");
};

const atTime = (day: Date, hours: string, minutes?: string) => {
    const d = new Date(day);
    d.setHours(Number(hours), minutes ? Number(minutes) : 0, 0, 0);
    return d;
};

// Same shape as Aurion's timestamps (ds.ts builds its own lessons with it).
const DATETIME_FORMAT = "yyyy-MM-dd'T'HH:mm:ss";

// The nominal end handed back to the API must carry its offset: API-v2 runs
// in UTC and compares instants, and Aurion's own timestamps have one too
// ("+0100").
const ORIG_DATETIME_FORMAT = "yyyy-MM-dd'T'HH:mm:ssxxx";

/** What a stretched exam carries on top of the raw lesson. */
export type StretchedLesson = Lesson & {
    origStart?: string;
    origEnd?: string;
    origTitle?: string;
};

/**
 * With "tiers temps" on, every exam of the planning is stretched by a third
 * of its duration (4 h → 5 h 20). Everything else, and the toggle off, is
 * left untouched — the home cards, the widget and the calendar export always
 * use the raw planning. When Aurion's title carries its own TT slot
 * ("Horaire TT: …", "horaire tiers-temps: …"), that exact, possibly shifted,
 * slot wins over the arithmetic, and its room ("Salle TT", "en salle …")
 * replaces the nominal one. A stretched exam keeps its nominal bounds in
 * `origStart` / `origEnd` and, when its title was rewritten, the Aurion one
 * in `origTitle` (FullCalendar files them under extendedProps) so the
 * calendar can hatch the added zones and the drawer can still look the event
 * up in Aurion.
 */
export function applyExtraTime(
    lessons: Lesson[],
    enabled: boolean
): StretchedLesson[] {
    if (!enabled) return lessons;

    return lessons.map((lesson) => {
        if (!isExam(lesson)) return lesson;

        const start = toDate(lesson.start);
        const end = toDate(lesson.end);

        const tt = TT_SCHEDULE.exec(lesson.title);
        let stretchedStart = start;
        let stretchedEnd: Date;
        if (tt) {
            // Both ends on the nominal start's day: an exam never crosses
            // midnight.
            stretchedStart = atTime(start, tt[1], tt[2]);
            stretchedEnd = atTime(start, tt[3], tt[4]);
            if (stretchedEnd <= stretchedStart) {
                // A mangled schedule would shrink the exam: ignore it.
                stretchedStart = start;
                stretchedEnd = end;
            }
        } else {
            stretchedEnd = new Date(
                end.getTime() + (end.getTime() - start.getTime()) / 3
            );
        }

        const title = withTtRoom(lesson, tt?.[5]);

        return {
            ...lesson,
            title,
            start: format(stretchedStart, DATETIME_FORMAT),
            end: format(stretchedEnd, DATETIME_FORMAT),
            origStart: format(start, ORIG_DATETIME_FORMAT),
            origEnd: lesson.end,
            ...(title === lesson.title ? {} : { origTitle: lesson.title }),
        };
    });
}

/**
 * The Aurion event behind a stretched one: the drawer looks its details up by
 * title and times, so it must ask with the nominal reference — the TT rewrite
 * shifts the start earlier and swaps the room. The originals ride on the
 * lesson itself (home cards) or under FullCalendar's extendedProps (calendar).
 */
export const aurionEventRef = (
    event: StretchedLesson & { extendedProps?: Partial<StretchedLesson> }
): EventRef => ({
    title: event.origTitle ?? event.extendedProps?.origTitle ?? event.title,
    start: event.origStart ?? event.extendedProps?.origStart ?? event.start,
    end: event.origEnd ?? event.extendedProps?.origEnd ?? event.end,
});

// The added-time label drawn on the hatched zone ("+30m", "+1h30"). Zones
// shorter than this get none — the text wouldn't fit.
export const EXTRA_TIME_LABEL_MIN_MINUTES = 30;

export const formatExtraTimeLabel = (addedMs: number): string | null => {
    const minutes = Math.round(addedMs / 60_000);
    if (minutes < EXTRA_TIME_LABEL_MIN_MINUTES) return null;

    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    if (hours === 0) return `+${rest}m`;
    return rest === 0 ? `+${hours}h` : `+${hours}h${rest}`;
};
