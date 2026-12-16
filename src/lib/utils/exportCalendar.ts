import { addDays, startOfDay } from "date-fns";
import { Lesson } from "@/types/aurion";
import i18n from "@/i18n";
import { isInstructionLine, isPlaceLabel } from "./exam-rooms";
import { formatLessonLocation, parseFromTitle, toDate } from "./home";

export type ExportRange = "1w" | "2w" | "all";

const RANGE_DAYS: Record<Exclude<ExportRange, "all">, number> = {
    "1w": 7,
    "2w": 14,
};

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder();

const escapeIcsText = (text: string): string => {
    return text
        .replace(/\\/g, "\\\\") // \ → \\
        .replace(/;/g, "\\;") // ; → \;
        .replace(/,/g, "\\,") // , → \,
        .replace(/\r\n/g, "\\n")
        .replace(/\r/g, "\\n")
        .replace(/\n/g, "\\n"); // \n → \n (dans le texte)
};

/**
 * Fold long ICS lines at 75 UTF-8 octets (RFC 5545 §3.1) without splitting
 * multibyte characters across continuation lines.
 */
export const foldIcsLine = (line: string): string => {
    const bytes = utf8Encoder.encode(line);
    if (bytes.length <= 75) return line;
    const parts: string[] = [];
    let offset = 0;
    let first = true;
    while (offset < bytes.length) {
        const limit = first ? 75 : 74;
        let end = Math.min(offset + limit, bytes.length);
        while (end > offset && (bytes[end] & 0xc0) === 0x80) {
            end--;
        }
        if (end === offset) {
            end = Math.min(offset + limit, bytes.length);
        }
        const chunk = utf8Decoder.decode(bytes.subarray(offset, end));
        parts.push(first ? chunk : ` ${chunk}`);
        offset = end;
        first = false;
    }
    return parts.join("\r\n");
};

const formatDateUTC = (date: Date): string => {
    const pad = (n: number) => n.toString().padStart(2, "0");
    return (
        date.getUTCFullYear().toString() +
        pad(date.getUTCMonth() + 1) +
        pad(date.getUTCDate()) +
        "T" +
        pad(date.getUTCHours()) +
        pad(date.getUTCMinutes()) +
        pad(date.getUTCSeconds()) +
        "Z"
    );
};

const formatDateLocalDay = (date: Date): string => {
    const pad = (n: number) => n.toString().padStart(2, "0");
    return (
        date.getFullYear().toString() +
        pad(date.getMonth() + 1) +
        pad(date.getDate())
    );
};

/** 32-bit FNV-1a, hex-encoded. Synchronous, so it works off HTTPS too. */
const fnv1a = (input: string): string => {
    let hash = 0x811c9dc5;
    for (let index = 0; index < input.length; index++) {
        hash ^= input.charCodeAt(index);
        hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, "0");
};

/**
 * Stable UID for one course, derived from its content.
 *
 * Aurion reissues its event ids on every schedule load, so `lesson.id` cannot
 * identify a course from one export to the next: re-importing the file would
 * duplicate every event instead of updating it. The API's subscription feed
 * works around the same thing with a content hash. Start instant plus a hash
 * of the raw title (which carries the room, the type and the teacher) stays
 * put, while a moved or rescheduled course gets a new UID and calendar apps
 * treat the old occurrence as removed.
 */
const eventUid = (lesson: Lesson, start: Date): string =>
    `${start.getTime()}-${fnv1a(lesson.title)}@mauria`;

/**
 * Filter lessons to the selected export window.
 * "1w" and "2w" start at local midnight today and cover the next 7 / 14 days
 * so today's classes and weekend exports before a school week are never empty.
 */
export const filterLessonsByRange = (
    events: Lesson[],
    range: ExportRange,
    now: Date = new Date()
): Lesson[] => {
    if (range === "all") return events;
    const rangeStart = startOfDay(now);
    const rangeEnd = addDays(rangeStart, RANGE_DAYS[range]);

    return events.filter((lesson) => {
        const start = toDate(lesson.start);
        if (Number.isNaN(start.getTime())) return false;
        const end = toDate(lesson.end);
        if (Number.isNaN(end.getTime()) || end.getTime() <= start.getTime()) {
            return start >= rangeStart && start < rangeEnd;
        }
        return end > rangeStart && start < rangeEnd;
    });
};

export const getExportFilename = (range: ExportRange): string => {
    if (range === "1w") return "mauria-planning-1w.ics";
    if (range === "2w") return "mauria-planning-2w.ics";
    return "mauria-planning.ics";
};

/**
 * Convert an HTTPS calendar subscription URL to the `webcal://` scheme that
 * Apple Calendar (iOS, iPadOS, macOS) intercepts natively with a one-tap
 * "Subscribe" prompt.
 */
export const toWebcalUrl = (httpsUrl: string): string =>
    httpsUrl.replace(/^https?:\/\//i, "webcal://");

const isCapacitorNative = (): boolean => {
    if (typeof window === "undefined") return false;
    const cap = (
        window as unknown as {
            Capacitor?: { isNativePlatform?: () => boolean };
        }
    ).Capacitor;
    return Boolean(cap?.isNativePlatform?.());
};

const isStandalonePwa = (): boolean => {
    if (typeof window === "undefined" || typeof navigator === "undefined") {
        return false;
    }
    return (
        Boolean(window.matchMedia?.("(display-mode: standalone)").matches) ||
        Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
    );
};

export const isIosDevice = (): boolean => {
    if (typeof navigator === "undefined") return false;
    const ua = navigator.userAgent;
    if (/iPhone|iPad|iPod/i.test(ua)) return true;
    // iPadOS 13+ reports Macintosh in the UA string with multi-touch.
    return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
};

export const isAppleDevice = (): boolean => {
    if (typeof navigator === "undefined") return false;
    return isIosDevice() || /Macintosh|Mac OS X/i.test(navigator.userAgent);
};

/**
 * True mobile Safari on iOS/iPadOS (not Capacitor WKWebView, not standalone
 * PWA, not third-party iOS browsers). There, a direct blob download of
 * `text/calendar` lets Safari hand the file straight to Apple Calendar's
 * "Add All" preview instead of routing through the iOS Share Sheet.
 */
export const isIosSafari = (): boolean => {
    if (!isIosDevice()) return false;
    if (isCapacitorNative() || isStandalonePwa()) return false;
    const ua = navigator.userAgent;
    return (
        /Safari/i.test(ua) &&
        !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA/i.test(ua)
    );
};

export const buildIcsContent = (
    events: Lesson[],
    now: Date = new Date()
): string => {
    const dtstamp = formatDateUTC(now);
    const lines: string[] = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Mauria//Planning//FR",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "X-WR-CALNAME:Mauria",
    ];

    for (const lesson of events) {
        const start = toDate(lesson.start);
        const end = toDate(lesson.end);
        if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
            continue;
        }

        const parsed = parseFromTitle(lesson);
        const course = parsed.courseTitle || i18n.t("schedulePage.calendar.untitledEvent");
        const room = parsed.location !== course &&
            isPlaceLabel(parsed.location) && !isInstructionLine(parsed.location)
            ? formatLessonLocation(parsed.location).replace(/(^| \/ )salle\s+/gi, "$1")
            : "";
        const summary = room ? `${room} · ${course}` : course;
        const descriptionParts = [
            `${i18n.t("schedulePage.calendar.teacher")}: ${parsed.teacher || i18n.t("schedulePage.calendar.unknown")}, ${i18n.t("schedulePage.calendar.type")}: ${parsed.type || i18n.t("schedulePage.calendar.unknown")}`,
            ...(parsed.notes ? [parsed.notes] : []),
        ];

        lines.push("BEGIN:VEVENT");
        lines.push(`UID:${eventUid(lesson, start)}`);
        lines.push(`DTSTAMP:${dtstamp}`);

        if (lesson.allDay) {
            const startDay = formatDateLocalDay(start);
            const endDay = formatDateLocalDay(end);
            const exclusiveEnd =
                endDay > startDay ? endDay : formatDateLocalDay(addDays(start, 1));
            lines.push(`DTSTART;VALUE=DATE:${startDay}`);
            lines.push(`DTEND;VALUE=DATE:${exclusiveEnd}`);
        } else {
            lines.push(`DTSTART:${formatDateUTC(start)}`);
            lines.push(`DTEND:${formatDateUTC(end)}`);
        }

        lines.push(`SUMMARY:${escapeIcsText(summary)}`);
        lines.push(`LOCATION:${escapeIcsText(parsed.location || "Mauria")}`);
        lines.push(`DESCRIPTION:${escapeIcsText(descriptionParts.join("\n\n"))}`);
        lines.push("END:VEVENT");
    }

    lines.push("END:VCALENDAR");
    return lines.map(foldIcsLine).join("\r\n") + "\r\n";
};

const triggerBlobDownload = (blob: Blob, filename: string): void => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // Keep the object URL alive long enough for WebKit/Safari to finish
    // reading the blob before revoking it.
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

export const exportCalendar = async (
    events: Lesson[],
    range: ExportRange = "all"
): Promise<number> => {
    const filtered = filterLessonsByRange(events, range);
    if (filtered.length === 0) return 0;

    const filename = getExportFilename(range);
    const icsContent = buildIcsContent(filtered);
    const blob = new Blob([icsContent], {
        type: "text/calendar;charset=utf-8",
    });

    // On mobile Safari, a direct .ics download hands the file to Apple
    // Calendar's "Add All" preview without detouring through the Share Sheet.
    if (isIosSafari()) {
        triggerBlobDownload(blob, filename);
        return filtered.length;
    }

    const file = new File([blob], filename, { type: "text/calendar" });

    // Web Share API : fonctionne dans les WebViews iOS (Capacitor/PWA) et Android
    if (navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file], title: "Mauria Planning" });
            return filtered.length;
        } catch (error) {
            // L'utilisateur a fermé la share sheet : ne rien faire.
            if ((error as DOMException).name === "AbortError") {
                return filtered.length;
            }
            // Chrome/Opera/Android rejettent le partage de fichiers .ics par
            // sécurité (NotAllowedError) même quand canShare() a répondu true :
            // on retombe sur le téléchargement ci-dessous.
        }
    }

    // Fallback navigateur web classique
    triggerBlobDownload(blob, filename);
    return filtered.length;
};
