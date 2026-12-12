import { useEffect, useState } from "react";

import { isSameDay } from "date-fns";

import { Lesson } from "@/types/aurion";
import { Building, Room } from "@/types/findmyroom";
import {
    formatBuildingName,
    formatRoomName,
    getCommonPrefixTokenCount,
} from "./findmyroom";
import { formatLessonLocation, parseFromTitle, toDate } from "./home";
import { getFromStorage, saveToStorage } from "./storage";

export const FREE_ROOMS_SUGGESTIONS_STORAGE_KEY =
    "mauria-free-rooms-suggestions";

const FREE_ROOMS_SUGGESTIONS_EVENT = "mauria-free-rooms-suggestions-change";

// On by default: the block stays out of the way unless a pause actually
// happens, and the settings can turn it off.
export const readFreeRoomsSuggestionsEnabled = (): boolean => {
    if (typeof window === "undefined") {
        return true;
    }

    const stored = getFromStorage(FREE_ROOMS_SUGGESTIONS_STORAGE_KEY);
    return stored === null ? true : stored === "true";
};

export const setFreeRoomsSuggestionsEnabled = (enabled: boolean) => {
    if (typeof window === "undefined") {
        return;
    }

    saveToStorage(FREE_ROOMS_SUGGESTIONS_STORAGE_KEY, String(enabled));
    window.dispatchEvent(new Event(FREE_ROOMS_SUGGESTIONS_EVENT));
};

export const useFreeRoomsSuggestionsEnabled = (): boolean => {
    const [enabled, setEnabled] = useState<boolean>(
        readFreeRoomsSuggestionsEnabled
    );

    useEffect(() => {
        const handler = () => setEnabled(readFreeRoomsSuggestionsEnabled());

        window.addEventListener(FREE_ROOMS_SUGGESTIONS_EVENT, handler);
        window.addEventListener("storage", handler);

        return () => {
            window.removeEventListener(FREE_ROOMS_SUGGESTIONS_EVENT, handler);
            window.removeEventListener("storage", handler);
        };
    }, []);

    return enabled;
};

// The block opens 20 min before the pause and closes 10 min before the next
// lesson — the time it takes to walk there.
export const SUGGESTION_LEAD_MS = 20 * 60 * 1000;
export const SUGGESTION_WALK_MS = 10 * 60 * 1000;

// Anything shorter isn't worth leaving the corridor for.
export const MIN_PAUSE_MS = 30 * 60 * 1000;

export const MAX_ROOM_SUGGESTIONS = 2;

/** A lesson room, once matched against findmyroom's buildings. */
export type PauseAnchor = {
    buildingCode: string;
    /** The room alone, as the lesson spells it ("C403"). */
    room: string;
};

export type Pause = {
    /** End of the lesson the pause follows. */
    start: Date;
    /** Start of the lesson it leads to. */
    end: Date;
    /** The lesson left behind; null when it has no usable room. */
    leaving: PauseAnchor | null;
    /** The lesson the pause leads to; null when it has no usable room. */
    next: PauseAnchor | null;
};

export type RoomSuggestion = {
    room: Room;
    /** The lesson room this room is the closest to. */
    anchor: PauseAnchor;
    /** Display name, the redundant building prefix already dropped. */
    name: string;
};

const BUILDING_HINT_MIN_LENGTH = 2;

const normalizeLabel = (value: string) =>
    value.replace(/_/g, " ").replace(/\s+/g, " ").trim().toLowerCase();

const escapeRegExp = (value: string) =>
    value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Whole-word containment, so "ALG" doesn't match inside another word.
const containsHint = (label: string, hint: string) =>
    new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(hint)}(?:$|[^a-z0-9])`).test(
        label
    );

// findmyroom's codes ("PR_39BV") never show up in an Aurion room label, its
// short name does ("Palais Rameau"). Both are tried, longest hint first.
function buildingHints(building: Building): string[] {
    const hints = [
        formatBuildingName(building.nom),
        ...building.code.split("_"),
    ];
    return hints
        .map(normalizeLabel)
        .filter((hint) => hint.length >= BUILDING_HINT_MIN_LENGTH)
        .sort((a, b) => b.length - a.length);
}

/** The findmyroom building an Aurion room label points at, if any. */
export function findBuildingForLocation(
    location: string,
    buildings: Building[]
): Building | null {
    const label = normalizeLabel(location);
    if (!label) return null;

    let best: { building: Building; hintLength: number } | null = null;
    for (const building of buildings) {
        const hint = buildingHints(building).find((candidate) =>
            containsHint(label, candidate)
        );
        if (!hint) continue;
        if (!best || hint.length > best.hintLength) {
            best = { building, hintLength: hint.length };
        }
    }

    return best?.building ?? null;
}

/** The first room-looking word of a compact label that isn't the building. */
function extractRoom(compact: string, building: Building): string | null {
    const hints = buildingHints(building);
    const words = compact.split(/[\s,]+/).filter(Boolean);

    return (
        words.find((word) => {
            const normalized = normalizeLabel(word);
            if (!/\d/.test(normalized)) return false;
            // "39BV", "2AML": building parts, not a room.
            return !hints.some((hint) => hint.split(" ").includes(normalized));
        }) ?? null
    );
}

/** The room and building a lesson points at, when both are known. */
export function matchPauseAnchor(
    lesson: Lesson,
    buildings: Building[]
): PauseAnchor | null {
    const { location } = parseFromTitle(lesson);
    if (!location) return null;

    const building = findBuildingForLocation(location, buildings);
    if (!building) return null;

    const room = extractRoom(formatLessonLocation(location), building);
    if (!room) return null;

    return { buildingCode: building.code, room };
}

/**
 * The pause the student is about to take, if any: the gap between two lessons
 * of the day, open from 20 min before the first one ends to 10 min before the
 * next one starts. Lessons without a findmyroom building are still a pause —
 * they just can't anchor a suggestion.
 */
export function findPause(
    lessons: Lesson[],
    buildings: Building[],
    now: Date
): Pause | null {
    const timed = lessons
        .filter((lesson) => !lesson.allDay)
        .map((lesson) => ({
            lesson,
            start: toDate(lesson.start),
            end: toDate(lesson.end),
        }))
        .filter(({ start, end }) => isSameDay(start, now) && end > start)
        .sort((a, b) => a.start.getTime() - b.start.getTime());

    const nowTime = now.getTime();
    for (let i = 0; i < timed.length - 1; i++) {
        const before = timed[i];
        const after = timed[i + 1];
        if (!before || !after) continue;
        if (!isSameDay(after.start, before.start)) continue;

        const pauseStart = before.end.getTime();
        const pauseEnd = after.start.getTime();
        if (pauseEnd - pauseStart < MIN_PAUSE_MS) continue;
        if (nowTime < pauseStart - SUGGESTION_LEAD_MS) continue;
        if (nowTime > pauseEnd - SUGGESTION_WALK_MS) continue;

        const leaving = matchPauseAnchor(before.lesson, buildings);
        const next = matchPauseAnchor(after.lesson, buildings);
        if (!leaving && !next) return null;

        return { start: before.end, end: after.start, leaving, next };
    }

    return null;
}

const ROOM_ZONE = /[a-z]/i;

const roomZone = (room: string): string | null => {
    const match = ROOM_ZONE.exec(room);
    return match ? match[0].toUpperCase() : null;
};

const roomNumber = (room: string): number | null => {
    const match = /\d+/.exec(room);
    return match ? parseInt(match[0], 10) : null;
};

// "IC2_C404" with one shared prefix token -> "C404".
const roomLabel = (salle: string, prefixTokens: number): string =>
    salle.split("_").slice(prefixTokens)[0] ?? salle;

// The same floor zone first ("C" for a C403), then the nearest number: the
// rooms a student walks past before reaching the one they are leaving.
function compareCloseness(
    a: Room,
    b: Room,
    anchorRoom: string,
    prefixTokens: number
): number {
    const zone = roomZone(anchorRoom);
    const number = roomNumber(anchorRoom);
    const labelA = roomLabel(a.salle, prefixTokens);
    const labelB = roomLabel(b.salle, prefixTokens);

    const zoneDelta =
        Number(roomZone(labelA) !== zone) - Number(roomZone(labelB) !== zone);
    if (zoneDelta !== 0) return zoneDelta;

    const distance = (label: string): number => {
        const value = roomNumber(label);
        if (value === null || number === null) return Number.MAX_SAFE_INTEGER;
        return Math.abs(value - number);
    };
    const delta = distance(labelA) - distance(labelB);
    return delta !== 0 ? delta : labelA.localeCompare(labelB);
}

/**
 * The two free rooms to suggest during the pause: one next to the lesson the
 * student leaves, one next to the one it leads to when both sit in the same
 * building, and the closest remaining rooms otherwise. Nothing when the rooms
 * of that building aren't known or none is free.
 */
export function pickRoomSuggestions(
    rooms: Room[],
    pause: Pause,
    limit = MAX_ROOM_SUGGESTIONS
): RoomSuggestion[] {
    const buildingCode =
        pause.leaving?.buildingCode ?? pause.next?.buildingCode ?? null;
    if (!buildingCode) return [];

    const free = rooms.filter((room) => room.statut === "DISPONIBLE");
    if (free.length === 0) return [];

    const prefixTokens = getCommonPrefixTokenCount(
        rooms.map((room) => room.salle)
    );
    const anchors = [pause.leaving, pause.next].filter(
        (anchor): anchor is PauseAnchor =>
            anchor !== null && anchor.buildingCode === buildingCode
    );

    const picked: RoomSuggestion[] = [];
    const taken = new Set<string>();

    const add = (room: Room, anchor: PauseAnchor) => {
        taken.add(room.salle);
        picked.push({
            room,
            anchor,
            name: formatRoomName(room.salle, prefixTokens),
        });
    };

    for (const anchor of anchors) {
        const candidates = free
            .filter((room) => !taken.has(room.salle))
            .sort((a, b) => compareCloseness(a, b, anchor.room, prefixTokens));
        if (candidates.length === 0) break;
        add(candidates[0], anchor);
        if (picked.length === limit) return picked;
    }

    // One anchor only (no room on the other side, or another building): fill
    // the remaining slots with the next closest rooms.
    const fillAnchor = anchors[0];
    if (!fillAnchor) return [];
    for (const room of free
        .filter((candidate) => !taken.has(candidate.salle))
        .sort((a, b) => compareCloseness(a, b, fillAnchor.room, prefixTokens))) {
        if (picked.length === limit) break;
        add(room, fillAnchor);
    }

    return picked;
}
