import {
    LearningCategoryPage,
    LearningCourseContents,
    LearningFolderFile,
    LearningLoginStatus,
} from "@/types/learning";
import { apiRequest, APIResponse, API_URL } from "./helper";
import { getSession } from "./aurion";

/**
 * Junia Learning (Moodle behind Microsoft SSO) via API-v2.
 *
 * The data requests ride the API's cached Moodle session; when there is
 * none (cold app, expired session), they answer `learningLoginRequired`
 * and the page runs the interactive A2F flow: `startLearningLogin` drives
 * the Microsoft login up to the push and returns the number-matching code,
 * `pollLearningLoginStatus` follows the approval.
 */

export const LEARNING_LOGIN_REQUIRED = "learningLoginRequired";

async function learningRequest<T>(
    path: string,
    extra?: Record<string, unknown>
): Promise<APIResponse<T> | null> {
    const session = getSession();
    if (!session) return null;
    return apiRequest<APIResponse<T>>(path, "POST", {
        ...session,
        ...extra,
    });
}

export async function startLearningLogin(): Promise<
    APIResponse<{ attemptId: string; state: string; code: string | null }> | null
> {
    const session = getSession();
    if (!session) return null;
    return apiRequest<
        APIResponse<{
            attemptId: string;
            state: string;
            code: string | null;
        }>
    >("/learning/login/start", "POST", session);
}

export async function pollLearningLoginStatus(
    attemptId: string
): Promise<APIResponse<LearningLoginStatus> | null> {
    return apiRequest<APIResponse<LearningLoginStatus>>(
        `/learning/login/status?attemptId=${encodeURIComponent(attemptId)}`,
        "GET"
    );
}

/** How far the API-side scrape has come, while a slow request is in flight. */
export interface LearningProgress {
    phase: "catalogue" | "course";
    done: number;
    total: number;
}

/**
 * Progress of the scrape currently running on the API (enrolment catalogue
 * for the root categories, sections for a course). Null when nothing is
 * running — polled while the matching query is in flight, never blocking.
 */
export async function fetchLearningProgress(session: {
    email: string;
    password: string;
}): Promise<LearningProgress | null> {
    try {
        // POST, not a query string: the API keys the progress on the
        // credentials, and a password has no business in a URL.
        const response = await fetch(`${API_URL}/learning/progress`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(session),
        });
        if (!response.ok) return null;
        const payload = (await response.json()) as APIResponse<
            LearningProgress | null
        >;
        return payload.success ? (payload.data ?? null) : null;
    } catch {
        return null;
    }
}

/**
 * One level of the catalogue: no `categoryId` for the root categories
 * (JUNIA, CPGE - Ozanam, ...), a category id for its sub-categories and
 * courses. `refresh` drops the API's cached enrolments, so a new or lost
 * course shows up immediately instead of after the session TTL.
 */
export async function fetchLearningCategory(
    categoryId?: number,
    refresh?: boolean
): Promise<APIResponse<LearningCategoryPage> | null> {
    return learningRequest<LearningCategoryPage>("/learning/categories", {
        categoryId,
        refresh: refresh === true,
    });
}

export async function fetchLearningCourse(
    courseId: number
): Promise<APIResponse<LearningCourseContents> | null> {
    return learningRequest<LearningCourseContents>("/learning/course", {
        courseId,
    });
}

export async function fetchLearningFolder(
    url: string
): Promise<APIResponse<LearningFolderFile[]> | null> {
    return learningRequest<LearningFolderFile[]>("/learning/folder", {
        url,
    });
}

/**
 * The external URL an activity points at: the Wooclap event behind its iframe
 * (signed event URL, code and all), or where a Moodle link redirects. The
 * Moodle page in front of it needs a session the browser does not have, so it
 * is the API that reads it out and hands the target over.
 */
export async function resolveLearningActivity(
    url: string
): Promise<APIResponse<{ url: string }> | null> {
    return learningRequest<{ url: string }>("/learning/resolve", { url });
}

/**
 * URL the browser can download a Moodle file from: a short-lived token
 * stamped by the API, which streams the file with its own session cookies.
 */
export async function getLearningDownloadUrl(
    url: string
): Promise<string | null> {
    const data = await learningRequest<{ token: string }>(
        "/learning/download-link",
        { url }
    );
    const token = data?.data?.token;
    if (!token) return null;
    return `${API_URL}/learning/file?token=${encodeURIComponent(token)}`;
}

export type LearningFile =
    | { ok: true; blob: Blob; filename: string; contentType: string }
    | { ok: false; error: string };

/** Both Capacitor shells drop blob downloads; the system browser saves them. */
function isNativeShell(): boolean {
    const capacitor = (
        window as unknown as {
            Capacitor?: { isNativePlatform?: () => boolean };
        }
    ).Capacitor;
    if (capacitor?.isNativePlatform?.()) return true;
    return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

function decode(value: string): string {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}

/**
 * The bytes of a Moodle file, credentials included like every other request:
 * the viewer renders them inside the app, so a click never navigates away
 * and the proxy's token URL is not needed. Errors travel back as JSON, the
 * `learningLoginRequired` sentinel included. The body is read as a stream so
 * `onProgress` can report bytes against the `content-length` the API passes
 * through (null when Moodle did not announce a size).
 */
export async function fetchLearningFile(
    url: string,
    onProgress?: (received: number, total: number | null) => void
): Promise<LearningFile> {
    const session = getSession();
    if (!session) return { ok: false, error: LEARNING_LOGIN_REQUIRED };

    let response: Response;
    try {
        response = await fetch(`${API_URL}/learning/file`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...session, url }),
        });
    } catch {
        return { ok: false, error: "network" };
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
        const payload = (await response.json()) as APIResponse<unknown>;
        return { ok: false, error: payload.error ?? "fileError" };
    }
    if (!response.ok) {
        return { ok: false, error: `HTTP ${response.status}` };
    }

    const totalHeader = response.headers.get("content-length");
    const total = totalHeader ? Number(totalHeader) : null;
    let blob: Blob;
    if (!response.body) {
        blob = await response.blob();
        onProgress?.(blob.size, blob.size);
    } else {
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let received = 0;
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
                chunks.push(value);
                received += value.byteLength;
                onProgress?.(received, total);
            }
        }
        // Uint8Array<ArrayBufferLike> (what the reader yields) is not
        // assignable to BlobPart in this TS version; the cast is type-only.
        blob = new Blob(chunks as unknown as BlobPart[], {
            type: contentType || "application/octet-stream",
        });
    }
    const disposition = response.headers.get("content-disposition") ?? "";
    const filename = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(
        disposition
    )?.[1];
    return {
        ok: true,
        blob,
        contentType: contentType || blob.type,
        filename: filename ? decode(filename) : "",
    };
}

/** Fallback extension per content type, for a label Junia Learning gives bare. */
const EXTENSIONS: Record<string, string> = {
    "application/pdf": "pdf",
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/gif": "gif",
    "image/webp": "webp",
    "image/svg+xml": "svg",
    "audio/mpeg": "mp3",
    "video/mp4": "mp4",
    "text/plain": "txt",
    "text/csv": "csv",
};

/**
 * The name the saved file carries: the one Moodle gave it (that is the
 * filename on Junia Learning, cleaned by the API), or the label shown in the
 * app when the header did not make it through, extension included so the
 * phone still knows what to open.
 */
export function downloadName(file: LearningFile | null, label: string): string {
    if (file?.ok && file.filename) return file.filename;
    const base =
        label
            .replace(/[<>:"/\\|?*]/g, " ")
            .replace(/\s+/g, " ")
            .trim() || "fichier";
    if (/\.[a-z0-9]{1,5}$/i.test(base)) return base;
    const type = (file?.ok ? file.contentType : "").split(";")[0]?.trim() ?? "";
    const extension = EXTENSIONS[type.toLowerCase()];
    return extension ? `${base}.${extension}` : base;
}

/**
 * Saves a file outside the app: the native shells hand the token URL to the
 * system browser (their WebViews ignore blob downloads), the desktop browser
 * saves the blob itself — the one the viewer already holds.
 */
export async function downloadLearningFile(
    url: string,
    filename: string,
    loaded?: Blob
): Promise<"saved" | "handedOff" | "error"> {
    if (isNativeShell()) {
        const link = await getLearningDownloadUrl(url);
        if (!link) return "error";
        window.location.assign(link);
        return "handedOff";
    }
    let blob = loaded;
    if (!blob) {
        const file = await fetchLearningFile(url);
        if (!file.ok) return "error";
        blob = file.blob;
    }
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(objectUrl);
    return "saved";
}
