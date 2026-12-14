export type StudentName = {
    last: string;
    full: string;
};

export type RoomRange = {
    from: string;
    to: string;
    room: string;
};

const normalizeName = (value: string): string =>
    value
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[-'’.]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();

const isUpperOnly = (raw: string): boolean =>
    /[A-ZÀ-ÖØ-Þ]/.test(raw) && !/[a-zà-öø-ÿ]/.test(raw);

/**
 * Derive a student's normalized surname and "surname firstname" key from a
 * Junia email ("alexandre.paolo@student.junia.com" → last: "paolo",
 * full: "paolo alexandre"). Trailing homonym digits are stripped.
 */
export function studentNameFromEmail(
    email: string | null | undefined
): StudentName | null {
    if (!email) return null;
    const local = email.split("@")[0]?.trim();
    if (!local) return null;

    const dot = local.indexOf(".");
    if (dot === -1) return null;

    const first = normalizeName(local.slice(0, dot));
    const last = normalizeName(local.slice(dot + 1).replace(/\d+$/, ""));
    if (!last) return null;

    return { last, full: first ? `${last} ${first}` : last };
}

// Alphabetical exam-room assignments emitted by Aurion:
//   "ABE-CODJO Waliyath à PENOT Natys -> Amphi ALG 002-003, ALG, 2 rue Norbert Ségard"
//   "IBRAHIM Sébastien à ZHAO William → Salle ALG 201-202, ALG, 2 rue Norbert Ségard"
//   "De A à M -> Salle C401"
const ARROW_RANGE_LINE =
    /^(?:de\s+)?(.+?)\s+[àa]\s+(.+?)\s*(?:--+>|->|→|=>)\s*(.+)$/i;

// Colon variant is stricter so prose like "Pensez à … : …" never matches:
// endpoints must be single letters ("A à M : …") or uppercase surnames
// ("ABE-CODJO Waliyath à PENOT Natys : …").
const COLON_RANGE_LINE =
    /^(?:[Dd]e\s+)?([A-ZÀ-ÖØ-Þ][A-ZÀ-ÖØ-Þ'’ -]*(?:\s+[A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ'’-]+)?)\s+à\s+([A-ZÀ-ÖØ-Þ][A-ZÀ-ÖØ-Þ'’ -]*(?:\s+[A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ'’-]+)?)\s*:\s*(.+)$/;

const BOUND_TEXT = /^[A-Za-zÀ-ÖØ-öø-ÿ'’ -]+$/;

export function parseRoomRangeLine(line: string): RoomRange | null {
    const trimmed = line.trim();
    const match =
        ARROW_RANGE_LINE.exec(trimmed) ?? COLON_RANGE_LINE.exec(trimmed);
    if (!match) return null;

    const from = match[1].trim();
    const to = match[2].trim();
    const room = match[3].trim();
    if (!from || !to || !room) return null;
    if (!BOUND_TEXT.test(from) || !BOUND_TEXT.test(to)) return null;

    return { from, to, room };
}

/** Whether a student falls within an inclusive alphabetical room range. */
export function matchesRoomRange(
    student: StudentName,
    range: Pick<RoomRange, "from" | "to">
): boolean {
    const fromKey = normalizeName(range.from);
    const toKey = normalizeName(range.to);
    if (!fromKey || !toKey) return false;

    const afterFrom =
        fromKey.length === 1
            ? student.last.slice(0, 1) >= fromKey
            : isUpperOnly(range.from)
              ? student.last >= fromKey
              : student.full >= fromKey;
    if (!afterFrom) return false;

    if (toKey.length === 1) {
        return student.last.slice(0, 1) <= toKey;
    }
    if (isUpperOnly(range.to)) {
        return (
            student.last <= toKey || student.last.startsWith(`${toKey} `)
        );
    }
    return student.full <= toKey || student.full.startsWith(`${toKey} `);
}

export const isTtLine = (line: string): boolean =>
    /^(?:(?:salle|horaire)\s+(?:tt|tiers[\s-]*temps)\b|(?:tt|tiers[\s-]*temps)\s*:)/i.test(
        line.trim()
    );

const ROOM_LINE =
    /^(?:salle\b|amphi(?:th[ée]âtre)?\b|campus\b|b[âa]t(?:iment)?\b|ic[12]\b|alg\b|hei\b|isa\b|isen\b|palais\s+rameau\b|distanciel\b|[a-z]{0,4}\d{2,4}[a-z]?(?:\s*[-,/_]|\s|$))/i;

export const isRoomLine = (line: string): boolean => {
    const trimmed = line.trim();
    if (!trimmed || isTtLine(trimmed)) return false;
    return (
        ROOM_LINE.test(trimmed) ||
        /^[A-Za-z0-9_ ]{2,20}\s+-\s+(?:salle|amphi|labo|campus)/i.test(trimmed)
    );
};

// The first token is what separates a room from a qualifier: Aurion's room
// lines start with a code ("C401", "J104_COURS", "IC1 106", "20RT") or a place
// word ("Salle", "Amphi", "Labo"…), while its qualifiers start with a word
// ("projet YES", "Partiels selon planning", "Etude de cas - Point 1",
// "Passage du TASK … (salle avec prises)"). Codes need at least two digits, so
// "A4" or "Point 1" never passes for one.
const PLACE_AT_START =
    /^(?:[A-Z]{2,3}\s+)?(?:\d{2,4}[A-Za-z]{0,2}|(?:[A-Za-z]{1,4}\d{1,4}|[A-Za-z]{1,4}\s\d{2,4})[A-Za-z]{0,2}|salle|amphi|amphith[ée]âtre|labo|campus|b[âa]timent|atelier|halle|distanciel|visio|theia|classlab)\b/i;

// Campus venues Aurion writes with no code and no place word after them
// ("EPS à Ozanam", "Palais Rameau Food Lab", "IC1 espace projet 1").
const VENUE =
    /\b(?:ozanam|palais\s+rameau|espace\s+projet|coworking|la\s+halle|classlab|ccg|jnd|edf|marie-?h\s?olla|food\s?lab)\b/i;

/** Aurion glues its own labels with underscores ("J104_COURS"). */
const labelOf = (line: string) => line.replace(/_+/g, " ");

/**
 * Whether a line can be a place at all. Aurion writes non-room qualifiers in
 * the room field ("projet YES", "Partiels selon planning", "Vacances", an
 * English exam instruction): they must reach the notes instead of the card.
 */
export const isPlaceLabel = (line: string): boolean => {
    const label = labelOf(line);
    return PLACE_AT_START.test(label) || VENUE.test(label);
};

const INSTRUCTION_LINE =
    /^(?:aucun\s+documents?\b|tous\s+documents?\b|documents?\s+(?:autoris|interdit)|calculatrice\b|examen\s+sur\b|pensez\s+[àa]\b|ordinateur\b|sans\s+documents?\b|interdiction\b|note\s*:|consigne)/i;

export const isInstructionLine = (line: string): boolean =>
    INSTRUCTION_LINE.test(line.trim());

/**
 * Separate room information from exam instructions / TT notes in the lines
 * sitting above the course name in an Aurion title.
 *
 * When Aurion splits students across several rooms alphabetically
 * ("IBRAHIM … à ZHAO … -> Salle ALG 201-202, …"), pick the logged-in student's
 * room when unambiguous and fall back to all unique rooms joined by " / ".
 * Every non-room line (and the full breakdown for split exams) is returned as
 * `notes` so the planning drawer still exposes everything Aurion wrote.
 */
export function resolveLeadingBlock(
    leading: string[],
    studentEmail?: string | null
): { location: string; notes: string[] } {
    if (leading.length === 0) {
        return { location: "", notes: [] };
    }

    const ranges = leading
        .map((line) => parseRoomRangeLine(line))
        .filter((r): r is RoomRange => r !== null);

    if (ranges.length > 0) {
        const student = studentNameFromEmail(studentEmail);
        const matched = student
            ? ranges.find((r) => matchesRoomRange(student, r))
            : undefined;

        const uniqueRooms = [...new Set(ranges.map((r) => r.room))];
        return {
            location: matched ? matched.room : uniqueRooms.join(" / "),
            notes: leading,
        };
    }

    if (leading.length === 1) {
        const [only] = leading;
        if (!isPlaceLabel(only) || isTtLine(only)) {
            return { location: "", notes: [only] };
        }
        return { location: only, notes: [] };
    }

    const roomIndex = leading.findIndex((line) => isPlaceLabel(line));
    if (roomIndex !== -1) {
        return {
            location: leading[roomIndex],
            notes: leading.filter((_, i) => i !== roomIndex),
        };
    }

    if (isInstructionLine(leading[0]) || isTtLine(leading[0])) {
        return { location: "", notes: leading };
    }

    return { location: leading[0], notes: leading.slice(1) };
}
