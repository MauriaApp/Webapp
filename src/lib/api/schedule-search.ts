import { Lesson } from "@/types/aurion";
import {
    SearchEntityKind,
    SearchIndexStatus,
    SearchPeopleResult,
    SearchResult,
} from "@/types/schedule-search";
import { APIResponse, apiRequest } from "./helper";
import { getSession } from "./aurion";

/**
 * The schedule index lives in the API's memory and expires every Sunday, so
 * the first search of the week pays for the rebuild. These calls answer right
 * away whatever happens: the status they carry tells the page whether to show
 * a progress bar.
 */

export async function fetchSearchIndexStatus(): Promise<SearchIndexStatus | null> {
    const session = getSession();
    if (!session) return null;

    const res = await apiRequest<APIResponse<SearchIndexStatus>>(
        "/palantir/status",
        "POST",
        session
    );
    return res?.success ? (res.data ?? null) : null;
}

export async function searchSchedule(
    q: string,
    kinds?: SearchEntityKind[]
): Promise<SearchResult | null> {
    const session = getSession();
    if (!session || !q.trim()) return null;

    const res = await apiRequest<APIResponse<SearchResult>>(
        "/palantir/search",
        "POST",
        kinds?.length ? { ...session, q, kinds } : { ...session, q }
    );
    return res?.success ? (res.data ?? null) : null;
}

export async function fetchEntityPlanning(
    kind: SearchEntityKind,
    id: string
): Promise<Lesson[] | null> {
    const session = getSession();
    if (!session) return null;

    const res = await apiRequest<APIResponse<Lesson[]>>(
        "/palantir/planning",
        "POST",
        { ...session, kind, id }
    );
    return res?.success ? (res.data ?? null) : null;
}

/**
 * Teachers and students of the index, on the same search as
 * searchSchedule. The API answers 404 for anyone but admins, so this
 * silently yields null for them — no admin UI ever shows, the results
 * just blend into the normal list for those who may see them.
 */
export async function searchPeople(
    q: string
): Promise<SearchPeopleResult | null> {
    const session = getSession();
    if (!session || !q.trim()) return null;

    const res = await apiRequest<APIResponse<SearchPeopleResult>>(
        "/palantir/people",
        "POST",
        { ...session, q }
    );
    return res?.success ? (res.data ?? null) : null;
}
