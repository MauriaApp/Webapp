import {
    Lesson,
    Grade,
    Absence,
    AurionDocument,
    DocumentsResult,
    EventDetails,
} from "@/types/aurion";
import { apiRequest, APIResponse, API_URL } from "./helper";
import { getFromStorage, saveToStorage } from "../utils/storage";
import { queryClient } from "@/lib/query-client";
import {
    expectedFetchDuration,
    fetchJuniaStatus,
    isAurionSessionWarm,
    markAurionSession,
    type JuniaStatus,
    type SlowQueryKey,
} from "./junia-status";

const JUNIA_STATUS_STALE_MS = 1000 * 60; // same as useJuniaStatus

export const AURION_WARM_QUERY_KEY = ["aurionWarm"] as const;

// Same TTL as the API's session cache: past it, the warm-up has expired.
const WARM_TTL_MS = 1000 * 60 * 10;
const LAST_WARM_KEY = "aurionLastWarmAt";

/** Whether the last successful `/aurion/warm` is older than the API's TTL. */
export function isAurionWarmExpired(): boolean {
    const lastWarmAt = Number(getFromStorage(LAST_WARM_KEY));
    return !lastWarmAt || Date.now() - lastWarmAt >= WARM_TTL_MS;
}

/**
 * Re-run the warm-up before an Aurion fetch when the last one has expired.
 * Goes through the shared warm query so concurrent fetches await a single
 * request. Never throws: the fetch logs itself in anyway if warm fails.
 */
async function ensureAurionWarm(): Promise<void> {
    if (!isAurionWarmExpired()) return;
    try {
        await queryClient.fetchQuery({
            queryKey: AURION_WARM_QUERY_KEY,
            queryFn: warmAurionSession,
            staleTime: 0,
        });
    } catch {
        // Warm is an optimization, never a hard dependency.
    }
}

/**
 * Make sure BadJunia's timings are in the query cache before timing a fetch
 * against them. Awaits the shared juniaStatus query when it has no fresh
 * data yet (deduplicated across concurrent fetches), outside the measured
 * window. Returns null when the status is unreachable — the caller then
 * falls back to the measured constants.
 */
async function ensureJuniaStatus(): Promise<JuniaStatus | null> {
    try {
        const status = await queryClient.ensureQueryData({
            queryKey: ["juniaStatus"],
            queryFn: fetchJuniaStatus,
            staleTime: JUNIA_STATUS_STALE_MS,
        });
        return status ?? null;
    } catch {
        return null;
    }
}

/**
 * Wrap one of the slow Aurion fetches with console timing: logs the start,
 * then the elapsed time against the BadJunia-estimated duration. Applied in
 * the API layer so every page that fetches logs, not just the welcome one.
 */
async function timedAurionFetch<T>(
    key: SlowQueryKey,
    fn: () => Promise<T>
): Promise<T> {
    await ensureAurionWarm();
    // Load BadJunia's timings first (outside the measured window) so the
    // expected value is theirs, not the fallback constants.
    const status = await ensureJuniaStatus();
    const expected = expectedFetchDuration(status, key);
    const warm = isAurionSessionWarm();
    const start = performance.now();
    console.log(
        `[fetch] ${key} — start (expected ${expected}ms, ${
            warm ? "warm session" : "cold session"
        })`
    );
    try {
        return await fn();
    } finally {
        // The session (and its home tokens) are cached now: the next fetch
        // within the API's TTL only pays the feature page.
        markAurionSession();
        const elapsed = Math.round(performance.now() - start);
        console.log(
            `[fetch] ${key} — done in ${elapsed}ms (expected ${expected}ms)`
        );
    }
}

type PlanningEntry = APIResponse<Lesson[]>;
type GradeEntry = APIResponse<Grade[]>;
type AbsenceEntry = APIResponse<Absence[]>;

export function getSession() {
    const email = getFromStorage("email");
    const password = getFromStorage("password");
    return email && password ? { email, password } : null;
}

export function setSession(email: string, password: string) {
    saveToStorage("email", email);
    saveToStorage("password", password);
}

export async function fetchUser({
    email,
    password,
}: {
    email: string;
    password: string;
}) {
    const data = await apiRequest<{ success: boolean; error?: string }>(
        "/aurion/login",
        "POST",
        {
            email,
            password,
        }
    );
    if (data?.success) {
        // The API caches this fresh session and warms the home-page tokens
        // in the background: the session is fully warm once that page has
        // loaded, hence the delayed warm mark.
        const status = await ensureJuniaStatus();
        markAurionSession(status?.aurionTimes.home ?? 4500);
    }
    return data;
}

/**
 * Ensures the API's session for this account is logged in and its home-page
 * tokens are cached, without fetching any feature data. Fast no-op when the
 * session is already warm. Meant to be called once as soon as the app opens
 * (see `useAurionWarm`), before any of the actual feature fetches.
 */
export async function warmAurionSession(): Promise<boolean> {
    const session = getSession();
    if (!session) return false;

    const data = await apiRequest<{ success: boolean; error?: string }>(
        "/aurion/warm",
        "POST",
        session
    );
    if (data?.success) {
        saveToStorage(LAST_WARM_KEY, String(Date.now()));
        // The request only resolves once the home page has actually loaded,
        // so the tokens are usable right now — no delay like after a login.
        markAurionSession(0);
    }
    return !!data?.success;
}

export async function fetchPlanning(params?: {
    start?: string;
    end?: string;
}): Promise<PlanningEntry | null> {
    const session = getSession();
    if (!session) return null;
    const start = params?.start ?? null;
    const end = params?.end ?? null;

    const body = start && end ? { start, end, ...session } : session;

    return timedAurionFetch("planning", () =>
        apiRequest<PlanningEntry>(`/aurion/planning`, "POST", body)
    );
}

export type EventRef = Pick<Lesson, "title" | "start" | "end">;

export const eventDetailsKey = (lesson: EventRef) =>
    ["eventDetails", lesson.title, lesson.start, lesson.end] as const;

/** Whether this event's details are already in the query cache. */
export const hasEventDetails = (lesson: EventRef) =>
    queryClient.getQueryData(eventDetailsKey(lesson)) !== undefined;

/**
 * Teachers, learners and groups of one event. Aurion ids are regenerated on
 * every schedule load, so the API finds the event again by title and times.
 */
export async function fetchEventDetails(
    lesson: EventRef
): Promise<APIResponse<EventDetails> | null> {
    const session = getSession();
    if (!session) return null;
    return timedAurionFetch("eventDetails", () =>
        apiRequest<APIResponse<EventDetails>>(
            "/aurion/planning/event",
            "POST",
            {
                ...session,
                title: lesson.title,
                start: lesson.start,
                end: lesson.end,
            }
        )
    );
}

export async function fetchGrades(): Promise<GradeEntry | null> {
    const session = getSession();
    if (!session) return null;
    return timedAurionFetch("grades", () =>
        apiRequest<GradeEntry>("/aurion/grades", "POST", session)
    );
}

export async function fetchAbsences(): Promise<AbsenceEntry | null> {
    const session = getSession();
    if (!session) return null;
    return timedAurionFetch("absences", () =>
        apiRequest<AbsenceEntry>("/aurion/absences", "POST", session)
    );
}

type DocumentEntry = APIResponse<DocumentsResult>;

export async function fetchDocuments(): Promise<DocumentEntry | null> {
    const session = getSession();
    if (!session) return null;
    return timedAurionFetch("documents", () =>
        apiRequest<DocumentEntry>("/aurion/documents", "POST", session)
    );
}

/**
 * The permanent calendar subscription URL (ICS) of this account. The API
 * verifies the credentials first, then encrypts them into the URL itself —
 * calendar apps can only GET a URL, they cannot send a body. Unlike the
 * other routes the response carries the payload at the top level
 * (`{ success, url }`), not under `data`.
 */
export async function fetchCalendarUrl(): Promise<string | null> {
    const session = getSession();
    if (!session) return null;
    const data = await apiRequest<{
        success: boolean;
        url?: string;
        error?: string;
    }>("/aurion/calendar/url", "POST", session);
    return data?.success ? data.url ?? null : null;
}

/**
 * The permanent MCP connection URL, to paste into an AI client. Same scheme
 * as the calendar subscription: the identity is sealed inside the URL, so the
 * same credentials always give back the same link. The MCP endpoint it points
 * at does not exist yet on the API.
 */
export async function fetchMcpUrl(): Promise<string | null> {
    const session = getSession();
    if (!session) return null;
    const data = await apiRequest<{
        success: boolean;
        url?: string;
        error?: string;
    }>("/aurion/mcp/url", "POST", session);
    return data?.success ? data.url ?? null : null;
}

/**
 * Whether this account's calendar subscription stopped authenticating —
 * the Aurion password changed after the URL froze the old one. Drives the
 * "regenerate your link" banner in the settings.
 */
export async function fetchCalendarStatus(): Promise<boolean> {
    const session = getSession();
    if (!session) return false;
    const data = await apiRequest<APIResponse<{ broken: boolean }>>(
        "/aurion/calendar/status",
        "POST",
        session
    );
    return data?.success ? data.data?.broken === true : false;
}

/**
 * Outcome of a document download.  `handedOff` means the file left the app for
 * the system browser, so we know it started but never see it finish.
 */
export type DownloadOutcome =
    | { status: "saved"; filename: string }
    | { status: "handedOff" }
    | { status: "error" };

type DownloadRequest = Record<string, unknown>;

function buildDownloadRequest(
    doc: AurionDocument,
    session: Record<string, string>
): DownloadRequest {
    return {
        ...session,
        category: doc.category,
        docIndex: doc.docIndex,
        downloadType: doc.downloadType,
        submitParam: doc.submitParam,
        selectName: doc.selectName,
        optionValue: doc.optionValue,
        downloadButtonParam: doc.downloadButtonParam,
        consulterParam: doc.consulterParam,
    };
}

/**
 * Mobile WebViews silently drop `<a download>` on a `blob:` URL — neither
 * Capacitor shell registers a download handler — so the click did nothing and
 * the file never reached the phone.  There we hand a real GET URL to the system
 * browser instead, which saves it natively.
 */
function prefersBrowserDownload(): boolean {
    const capacitor = (
        window as unknown as {
            Capacitor?: { isNativePlatform?: () => boolean };
        }
    ).Capacitor;
    if (capacitor?.isNativePlatform?.()) return true;
    return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

/**
 * Downloads a document as a binary blob and triggers a browser save.
 * Used on desktop, where the anchor download works.
 */
async function saveDocumentBlob(
    body: DownloadRequest
): Promise<DownloadOutcome> {
    try {
        const response = await fetch(`${API_URL}/aurion/documents/download`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
        });
        if (!response.ok) return { status: "error" };

        const blob = await response.blob();
        const cd = response.headers.get("Content-Disposition");
        const filename = cd?.match(/filename="([^"]+)"/)?.[1] ?? "document.pdf";

        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        return { status: "saved", filename };
    } catch {
        return { status: "error" };
    }
}

/**
 * Mints a short-lived download link and navigates to it.  Both Capacitor
 * shells cancel an off-origin top-level navigation and pass the URL to the
 * system browser, so the app stays where it is.
 */
async function openDocumentInBrowser(
    body: DownloadRequest
): Promise<DownloadOutcome> {
    const data = await apiRequest<APIResponse<{ token: string }>>(
        "/aurion/documents/download-link",
        "POST",
        body
    );
    const token = data?.data?.token;
    if (!token) return { status: "error" };

    window.location.assign(
        `${API_URL}/aurion/documents/file?token=${encodeURIComponent(token)}`
    );
    return { status: "handedOff" };
}

export async function downloadDocument(
    doc: AurionDocument
): Promise<DownloadOutcome> {
    const session = getSession();
    if (!session) return { status: "error" };

    const body = buildDownloadRequest(doc, session);
    return prefersBrowserDownload()
        ? openDocumentInBrowser(body)
        : saveDocumentBlob(body);
}
