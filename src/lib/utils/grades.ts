import { Grade } from "@/types/aurion";
import {
    ISEN3_UES,
    findIsen3Module,
    getIsen3SemesterFromCode,
    isIsen3Code,
    normalizeIsen3Text,
    type Isen3Semester,
} from "@/lib/data/isen3-curriculum";
import {
    SemesterId,
    academicStartYear,
    semesterFromDate,
    getCurrentSemesterKey,
    parseFrDate,
} from "./semesters";

export type { SemesterId };
export { getCurrentSemesterKey };

function isArtifactGrade(grade: Grade): boolean {
    const values = Object.values(grade).map((v) => (v ?? "").toString().trim());
    return values.every((v) => v === "");
}

export function getGrades({
    semesterKey,
    grades,
}: {
    semesterKey?: string | null;
    grades: Grade[];
}): Grade[] {
    return grades.filter((grade) => {
        if (isArtifactGrade(grade)) return false;
        if (semesterKey) {
            return getGradeSemester(grade)?.key === semesterKey;
        }
        return true;
    });
}

/**
 * Aurion encodes the semester in the grade code, e.g.
 * `..._PART1_MATHS1`, `..._ANGLAIS_CLASSWORK_S2`, `..._TIPE_S2`.
 * CIR2 codes carry the global curriculum semester (`..._CIR2_S3_MATH5_P1`,
 * `..._CIR2_S4_ONDES_P1`) — odd semesters map to the first calendar
 * semester, even ones to the second.
 */
function semesterFromCode(code: string): 1 | 2 | null {
    const m =
        code.match(/_PART([12])(?:_|$)/i) ??
        // Two digits too: HEI5's last semester is _S10_.
        code.match(/_S([1-9][0-9]?)(?:_|$)/i);
    if (!m) return null;
    return Number(m[1]) % 2 === 0 ? 2 : 1;
}

export function getGradeSemester(grade: Grade): SemesterId | null {
    const d = parseFrDate(grade.date);
    if (!d) return null;
    const startYear = academicStartYear(d);
    const sem = semesterFromCode(grade.code) ?? semesterFromDate(d);
    return {
        key: `${startYear}-S${sem}`,
        yearLabel: `${startYear}-${String(startYear + 1).slice(2)}`,
        sem,
    };
}

/** Distinct semesters present in the grades, chronological order (oldest first). */
export function getGradeSemesters(grades: Grade[]): SemesterId[] {
    const map = new Map<string, SemesterId>();
    for (const grade of grades) {
        if (isArtifactGrade(grade)) continue;
        const s = getGradeSemester(grade);
        if (s) map.set(s.key, s);
    }
    return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
}

export type GradeBadgeInfo = {
    labelKey: string;
    rawCode: string;
    normalizedCode: string;
};

const gradeBadgeKeywordMap: Array<{ keyword: string; labelKey: string }> = [
    { keyword: "math", labelKey: "gradesPage.subjects.maths" },
    { keyword: "phys", labelKey: "gradesPage.subjects.physics" },
    { keyword: "optique", labelKey: "gradesPage.subjects.physics" },
    { keyword: "info", labelKey: "gradesPage.subjects.computerScience" },
    { keyword: "prog", labelKey: "gradesPage.subjects.computerScience" },
    { keyword: "web", labelKey: "gradesPage.subjects.computerScience" },
    { keyword: "anglais", labelKey: "gradesPage.subjects.english" },
    { keyword: "sii", labelKey: "gradesPage.subjects.sii" },
    // CIR: UE Physique, Électronique
    { keyword: "elec", labelKey: "gradesPage.subjects.physics" },
    { keyword: "meca", labelKey: "gradesPage.subjects.physics" },
    { keyword: "thermo", labelKey: "gradesPage.subjects.physics" },
    { keyword: "onde", labelKey: "gradesPage.subjects.physics" },
    { keyword: "autom", labelKey: "gradesPage.subjects.physics" },
    { keyword: "autoseq", labelKey: "gradesPage.subjects.physics" },
    // CIR: UE Informatique
    { keyword: "bdd", labelKey: "gradesPage.subjects.computerScience" },
    { keyword: "embarq", labelKey: "gradesPage.subjects.computerScience" },
    { keyword: "algo", labelKey: "gradesPage.subjects.computerScience" },
    { keyword: "logique", labelKey: "gradesPage.subjects.computerScience" },
    { keyword: "fhs", labelKey: "gradesPage.subjects.fhs" },
    // CIR: UE Humanités, Langues (hors Anglais)
    { keyword: "comm", labelKey: "gradesPage.subjects.fhs" },
    { keyword: "ecrit", labelKey: "gradesPage.subjects.fhs" },
    { keyword: "oral", labelKey: "gradesPage.subjects.fhs" },
    { keyword: "epistemo", labelKey: "gradesPage.subjects.fhs" },
    { keyword: "promo", labelKey: "gradesPage.subjects.fhs" },
    { keyword: "societe", labelKey: "gradesPage.subjects.fhs" },
    { keyword: "scisoc", labelKey: "gradesPage.subjects.fhs" },
    { keyword: "intercultur", labelKey: "gradesPage.subjects.fhs" },
    { keyword: "comp_rel", labelKey: "gradesPage.subjects.fhs" },
    { keyword: "odd", labelKey: "gradesPage.subjects.fhs" },
    { keyword: "eps", labelKey: "gradesPage.subjects.eps" },
    { keyword: "lv2", labelKey: "gradesPage.subjects.lv2" },
    { keyword: "langue vivante", labelKey: "gradesPage.subjects.lv2" },
    { keyword: "tipe", labelKey: "gradesPage.subjects.tipe" },
    { keyword: "projet passion", labelKey: "gradesPage.subjects.tipe" },
    // HEI3: one subject per UE of the official barème (guide d'année
    // FISE) — CME, EEA, MFE, NDC (→ Informatique), OME, HL, OT, Projet,
    // International. Must stay ahead of the generic "stage"/"projet"
    // entries: OME3_PROJET is a Marketing grade, not a Projet UE one.
    { keyword: "cme", labelKey: "gradesPage.subjects.chemistry" },
    { keyword: "eea", labelKey: "gradesPage.subjects.eea" },
    { keyword: "mfe", labelKey: "gradesPage.subjects.mfe" },
    { keyword: "ndc", labelKey: "gradesPage.subjects.computerScience" },
    { keyword: "ome", labelKey: "gradesPage.subjects.ome" },
    { keyword: "fh1", labelKey: "gradesPage.subjects.hl" },
    { keyword: "fh2", labelKey: "gradesPage.subjects.hl" },
    { keyword: "fh3", labelKey: "gradesPage.subjects.hl" },
    { keyword: "fh4", labelKey: "gradesPage.subjects.hl" },
    { keyword: "fh5", labelKey: "gradesPage.subjects.hl" },
    { keyword: "fh6", labelKey: "gradesPage.subjects.hl" },
    { keyword: "fh7", labelKey: "gradesPage.subjects.hl" },
    { keyword: "ar0", labelKey: "gradesPage.subjects.hl" },
    { keyword: "_ia_", labelKey: "gradesPage.subjects.ot" },
    { keyword: "cyber", labelKey: "gradesPage.subjects.ot" },
    { keyword: "ot1", labelKey: "gradesPage.subjects.ot" },
    { keyword: "prj1", labelKey: "gradesPage.subjects.projet" },
    { keyword: "prj2", labelKey: "gradesPage.subjects.projet" },
    { keyword: "prj3", labelKey: "gradesPage.subjects.projet" },
    { keyword: "break", labelKey: "gradesPage.subjects.international" },
    { keyword: "_ib_", labelKey: "gradesPage.subjects.international" },
    // S6 "Communication interculturelle": the bare "intercultur" keyword
    // below belongs to CIR's COMP_REL UE, so match the HEI3 code shape
    // specifically (all H3 codes carry the HEI_INGE_A3 class token).
    {
        keyword: "a3_s6_intercultur",
        labelKey: "gradesPage.subjects.international",
    },
    // CIR: UE Stage / UE Projet — après "projet passion" pour ne pas
    // capturer les codes CPG (PROJ_INFO/PROJ_ELEC matchent info/elec avant)
    { keyword: "stage", labelKey: "gradesPage.subjects.stage" },
    { keyword: "projet", labelKey: "gradesPage.subjects.projet" },
    { keyword: "pix", labelKey: "gradesPage.subjects.pix" },
    // ISEN3 (CIR3) : les codes A3 sont d'abord rattachés via le barème
    // officiel (findIsen3Module, voir getGradeBadgeInfoFromCode). Ces
    // mots-clés, placés en fin de liste pour ne jamais devancer ceux de
    // CIR1/CIR2/HEI3/CPG, ne servent que de filet de sécurité.
    { keyword: "robot", labelKey: "gradesPage.subjects.sii" },
    { keyword: "modelis", labelKey: "gradesPage.subjects.sii" },
    { keyword: "msda", labelKey: "gradesPage.subjects.sii" },
    { keyword: "langi", labelKey: "gradesPage.subjects.computerScience" },
    { keyword: "quantique", labelKey: "gradesPage.subjects.physics" },
    { keyword: "semicond", labelKey: "gradesPage.subjects.physics" },
    { keyword: "analog", labelKey: "gradesPage.subjects.physics" },
    { keyword: "bdd", labelKey: "gradesPage.subjects.computerScience" },
    { keyword: "python", labelKey: "gradesPage.subjects.computerScience" },
    { keyword: "devops", labelKey: "gradesPage.subjects.computerScience" },
    { keyword: "reseau", labelKey: "gradesPage.subjects.computerScience" },
    { keyword: "systeme", labelKey: "gradesPage.subjects.computerScience" },
    { keyword: "signal", labelKey: "gradesPage.subjects.eea" },
    { keyword: "freq", labelKey: "gradesPage.subjects.eea" },
    { keyword: "decrypt", labelKey: "gradesPage.subjects.fhs" },
    { keyword: "transition", labelKey: "gradesPage.subjects.fhs" },
    { keyword: "ethique", labelKey: "gradesPage.subjects.fhs" },
    { keyword: "equipe", labelKey: "gradesPage.subjects.fhs" },
    { keyword: "compta", labelKey: "gradesPage.subjects.ome" },
    { keyword: "marketing", labelKey: "gradesPage.subjects.ome" },
    { keyword: "economie", labelKey: "gradesPage.subjects.ome" },
    { keyword: "sante", labelKey: "gradesPage.subjects.ome" },
];

export type StudentClass =
    | "CPG1_MP2I"
    | "CPG1_MPSI"
    | "CPG2_MPI"
    | "CPG2_PSI"
    | "CIR1"
    | "CIR2"
    | "CIR3"
    | "H3"
    | "H4"
    | "H5";

/** Classes whose averages follow the official UE/module barèmes rather than
 * the flat per-subject coefficient tables. */
type UeClass = "CIR1" | "CIR2" | "CIR3" | "H3" | "H4" | "H5";

const CLASS_PATTERNS: Array<{ pattern: string; cls: StudentClass }> = [
    { pattern: "CPG1_MP2I", cls: "CPG1_MP2I" },
    { pattern: "CPG1_MPSI", cls: "CPG1_MPSI" },
    { pattern: "CPG2_MPI", cls: "CPG2_MPI" },
    { pattern: "CPG2_PSI", cls: "CPG2_PSI" },
    // The CIR cycle was renamed from the 2627 cohort on: the class token
    // in the grade codes went from CIR1/CIR2 to A1/A2 (2627_ISEN_A2_S3_
    // MATH5_EI1 is the same UE 1.3 as 2526_ISEN_CIR2_S3_MATH5_P1). The
    // legacy CIR patterns stay so earlier cohorts keep their history.
    // ISEN3 (1re année du cycle ingénieur, ex-CIR3) comes first: its
    // codes read 2627_ISEN_A3_S5_… or 2627_ISEN_INGE_A3_S6_….
    { pattern: "_ISEN_INGE_A3_", cls: "CIR3" },
    { pattern: "_ISEN_A3_", cls: "CIR3" },
    { pattern: "_ISEN_CIR3_", cls: "CIR3" },
    { pattern: "_ISEN_CSI3_", cls: "CIR3" },
    { pattern: "ISEN3", cls: "CIR3" },
    { pattern: "CIR3", cls: "CIR3" },
    { pattern: "CSI3", cls: "CIR3" },
    { pattern: "_ISEN_A1_", cls: "CIR1" },
    { pattern: "_ISEN_A2_", cls: "CIR2" },
    { pattern: "CIR1", cls: "CIR1" },
    { pattern: "CIR2", cls: "CIR2" },
    // HEI 3rd year of the ingé cycle (Junia FISE): Aurion marks its
    // grades 2627_HEI_INGE_A3_S5_<module>_<eval>_Gr<group>, for both
    // semesters (S5/S6). Earlier years (H1/H2 "Adimaker") follow a
    // different scheme and stay unsupported for now.
    { pattern: "_HEI_INGE_A3_", cls: "H3" },
    // HEI4/HEI5 keep the same code shape with the A4/A5 token and the
    // S7–S10 semesters, but a different barème (see HEI4_/HEI5_ tables).
    { pattern: "_HEI_INGE_A4_", cls: "H4" },
    { pattern: "_HEI_INGE_A5_", cls: "H5" },
];

export function detectStudentClass(grades: Grade[]): StudentClass | null {
    // A student's history holds codes from earlier cycles too (a CIR2
    // student still carries their CIR1 grades, a CPG2 their CPG1): the
    // most recent dated grade decides which class is current.
    let best: { cls: StudentClass; date: number } | null = null;
    for (const grade of grades) {
        const cls = CLASS_PATTERNS.find(({ pattern }) =>
            grade.code.toUpperCase().includes(pattern)
        )?.cls;
        if (!cls) continue;
        const time = parseFrDate(grade.date)?.getTime() ?? 0;
        if (best === null || time >= best.date) best = { cls, date: time };
    }
    return best?.cls ?? null;
}

export function isCpgClass(cls: StudentClass | null): boolean {
    return cls !== null && cls.startsWith("CPG");
}

export function isCirClass(
    cls: StudentClass | null
): cls is "CIR1" | "CIR2" | "CIR3" {
    return cls === "CIR1" || cls === "CIR2" || cls === "CIR3";
}

/** ISEN3 (1re année du cycle ingénieur ISEN, classe CIR3). */
export function isIsen3Class(cls: StudentClass | null): cls is "CIR3" {
    return cls === "CIR3";
}

// Classes whose averages follow the official UE/module barèmes (CIR,
// HEI3/H4/H5) rather than the flat per-subject coefficient tables.
export function isUeClass(cls: StudentClass | null): cls is UeClass {
    return (
        isCirClass(cls) ||
        cls === "H3" ||
        cls === "H4" ||
        cls === "H5"
    );
}

const subjectCoefficientsPerClass: Record<
    Exclude<StudentClass, UeClass>,
    Record<string, number>
> = {
    CPG1_MP2I: {
        "gradesPage.subjects.maths": 8,
        "gradesPage.subjects.physics": 6,
        "gradesPage.subjects.sii": 2,
        "gradesPage.subjects.computerScience": 6,
        "gradesPage.subjects.fhs": 2,
        "gradesPage.subjects.english": 2,
        "gradesPage.subjects.eps": 1,
        "gradesPage.subjects.lv2": 2,
        "gradesPage.subjects.tipe": 1,
    },
    CPG1_MPSI: {
        "gradesPage.subjects.maths": 8,
        "gradesPage.subjects.physics": 8,
        "gradesPage.subjects.sii": 4,
        "gradesPage.subjects.computerScience": 2,
        "gradesPage.subjects.fhs": 2,
        "gradesPage.subjects.english": 2,
        "gradesPage.subjects.eps": 1,
        "gradesPage.subjects.lv2": 2,
        "gradesPage.subjects.tipe": 1,
        "gradesPage.subjects.pix": 1,
    },
    CPG2_MPI: {
        "gradesPage.subjects.maths": 8,
        "gradesPage.subjects.physics": 6,
        "gradesPage.subjects.computerScience": 6,
        "gradesPage.subjects.fhs": 2,
        "gradesPage.subjects.english": 2,
        "gradesPage.subjects.eps": 1,
        "gradesPage.subjects.lv2": 2,
        "gradesPage.subjects.tipe": 1,
    },
    CPG2_PSI: {
        "gradesPage.subjects.maths": 8,
        "gradesPage.subjects.physics": 8,
        "gradesPage.subjects.sii": 4,
        "gradesPage.subjects.computerScience": 2,
        "gradesPage.subjects.fhs": 2,
        "gradesPage.subjects.english": 2,
        "gradesPage.subjects.eps": 1,
        "gradesPage.subjects.lv2": 2,
        "gradesPage.subjects.tipe": 1,
        "gradesPage.subjects.pix": 1,
    },
};

// UE-based averages (CIR, HEI3, HEI4, HEI5) follow the UE/ECTS scheme of
// the official "Calcul de moyenne" barèmes: a subject's coefficient is
// its UE's ECTS weight, and it changes between the two semesters of the
// year (Aurion encodes the semester in the grade codes, e.g.
// 2526_ISEN_CIR1_S2_MATH3_CC, 2627_HEI_INGE_A3_S6_...). CIR splits the
// Humanités UE between Anglais and FHS by module weight; HEI3 keeps one
// subject per UE. The Stage/Projet handling is CIR-specific: HEI3 grades
// its Projet UE and its IB UE like any other UE.
//
// HEI4/HEI5 (§4.1.3–4.1.6 of the guide d'année FISE) drop HEI3's
// CME/EEA/MFE/NDC spread for three generalist UEs — SI (Projet Technique
// + Management de projet), OME and HL — taken alongside one domain track.
// Only the socle is weighted below: the domain modules are coded
// S7_BAA013-style, per track (BAA, BTP, CITE, CM, ESE, IMS, INFOFIN,
// MOIL, MR, SRC, TIMTEX), and no grade sample confirms their shape yet,
// so their grades keep the per-subject fallback weight.
const HEI4_SOCLE: Record<string, number> = {
    "gradesPage.subjects.projet": 4,
    "gradesPage.subjects.ome": 4,
    "gradesPage.subjects.hl": 4,
};

// HEI5 S9 (§4.1.5): UE1 "OME 1" (4 ECTS) and UE2 "OME 2" (4 ECTS) both
// feed the OME subject; UE3 ENT is the company period / Projet YES (7).
const HEI5_S9: Record<string, number> = {
    "gradesPage.subjects.ome": 8,
    "gradesPage.subjects.stage": 7,
};

// HEI5 S10 (§4.1.6): a single 30-ECTS UE, the end-of-studies internship.
const HEI5_S10: Record<string, number> = {
    "gradesPage.subjects.stage": 30,
};

const ueSubjectCoefficients: Record<
    UeClass,
    [Record<string, number>, Record<string, number>] // [semester 1, semester 2]
> = {
    CIR1: [
        {
            // UE 1.1 — Maths 9, Physique/Élec 8, Info 7, Humanités 6 (Anglais 50 %)
            "gradesPage.subjects.maths": 9,
            "gradesPage.subjects.physics": 8,
            "gradesPage.subjects.computerScience": 7,
            "gradesPage.subjects.english": 3,
            "gradesPage.subjects.fhs": 3,
        },
        {
            // UE 1.2 — Maths 8, Physique/Élec 7, Info 7, Humanités 6 (Anglais 50 %)
            "gradesPage.subjects.maths": 8,
            "gradesPage.subjects.physics": 7,
            "gradesPage.subjects.computerScience": 7,
            "gradesPage.subjects.english": 3,
            "gradesPage.subjects.fhs": 3,
        },
    ],
    CIR2: [
        {
            // UE 1.3 — Maths 8, Physique/Élec 5, Info 8, Humanités 7 (Anglais 35 %), Stage 2
            "gradesPage.subjects.maths": 8,
            "gradesPage.subjects.physics": 5,
            "gradesPage.subjects.computerScience": 8,
            "gradesPage.subjects.english": 2.5,
            "gradesPage.subjects.fhs": 4.5,
            "gradesPage.subjects.stage": 2,
        },
        {
            // UE 1.4 — Maths 8, Physique/Élec 7, Info 6, Humanités 6 (Anglais 50 %), Projet 3
            "gradesPage.subjects.maths": 8,
            "gradesPage.subjects.physics": 7,
            "gradesPage.subjects.computerScience": 6,
            "gradesPage.subjects.english": 3,
            "gradesPage.subjects.fhs": 3,
            "gradesPage.subjects.projet": 3,
        },
    ],
    H3: [
        {
            // HEI3 S5 — UE ECTS from the guide d'année FISE: CME, EEA,
            // MFE, NDC, OME, HL and OT/Projet (one of the two per
            // semester) weigh 4 each, International Break 2.
            "gradesPage.subjects.chemistry": 4,
            "gradesPage.subjects.eea": 4,
            "gradesPage.subjects.mfe": 4,
            "gradesPage.subjects.computerScience": 4,
            "gradesPage.subjects.ome": 4,
            "gradesPage.subjects.hl": 4,
            "gradesPage.subjects.ot": 4,
            "gradesPage.subjects.projet": 4,
            "gradesPage.subjects.international": 2,
        },
        {
            // HEI3 S6 — same UE spread as S5
            "gradesPage.subjects.chemistry": 4,
            "gradesPage.subjects.eea": 4,
            "gradesPage.subjects.mfe": 4,
            "gradesPage.subjects.computerScience": 4,
            "gradesPage.subjects.ome": 4,
            "gradesPage.subjects.hl": 4,
            "gradesPage.subjects.ot": 4,
            "gradesPage.subjects.projet": 4,
            "gradesPage.subjects.international": 2,
        },
    ],
    CIR3: [
        {
            // ISEN3 S5 (00914md.pdf) — UE1.5.1 Systèmes auto. 7 (SII),
            // UE1.5.2 Électronique & Nano 9, UE1.5.3 Informatique 5,
            // UE1.5.4 Humanités 3 (Anglais 100 %), UE1.5.5 RSE 4 (FHS),
            // UE1.5.6 Interculturel 2. Remédiation (0 ECTS) non comptée.
            "gradesPage.subjects.sii": 7,
            "gradesPage.subjects.physics": 9,
            "gradesPage.subjects.computerScience": 5,
            "gradesPage.subjects.english": 3,
            "gradesPage.subjects.fhs": 4,
            "gradesPage.subjects.international": 2,
        },
        {
            // ISEN3 S6 — UE1.6.1 Signal 4 (EEA), UE1.6.2 Électronique 7,
            // UE1.6.3 Informatique 6, UE1.6.4 Humanités 4 (Anglais 50 %
            // → 2, autres modules → FHS 2), UE1.6.5 OME 4, UE1.6.6 Projet 5.
            "gradesPage.subjects.eea": 4,
            "gradesPage.subjects.physics": 7,
            "gradesPage.subjects.computerScience": 6,
            "gradesPage.subjects.english": 2,
            "gradesPage.subjects.fhs": 2,
            "gradesPage.subjects.ome": 4,
            "gradesPage.subjects.projet": 5,
        },
    ],
    // HEI4 S7/S8 share the same three socle UEs (§4.1.3, §4.1.4).
    H4: [HEI4_SOCLE, HEI4_SOCLE],
    H5: [HEI5_S9, HEI5_S10],
};

// Same recency rule as detectStudentClass: the semester of the most
// recent dated grade wins. Only matters for mixed-semester views.
function detectUeSemester(grades: Grade[]): 0 | 1 {
    let best: { sem: 1 | 2; date: number } | null = null;
    for (const grade of grades) {
        const sem = semesterFromCode(grade.code);
        if (!sem) continue;
        const time = parseFrDate(grade.date)?.getTime() ?? 0;
        if (best === null || time >= best.date) best = { sem, date: time };
    }
    return best?.sem === 2 ? 1 : 0;
}

export function getSubjectCoefficients(
    grades: Grade[]
): Record<string, number> {
    const cls = detectStudentClass(grades);
    if (isUeClass(cls)) {
        return ueSubjectCoefficients[cls][detectUeSemester(grades)];
    }
    return subjectCoefficientsPerClass[cls ?? "CPG1_MP2I"];
}

// CIR, HEI3, HEI4 and HEI5: official "Poids du module dans l'UE" from the
// barèmes. Each grade is attached to a module by substring-matching its
// code (entries are ordered most-specific first); the subject average then
// weights the module averages by these instead of the raw coefficient
// mass, matching the school's "Calcul de moyenne" sheets. Grades of a
// subject that match no module fall back to the coefficient-mass
// averaging (see computeAverages). CIR modules evaluated outside their
// UE's official barème (S2 Projet UE, S4 ODD) get an ECTS-proportional
// pseudo-weight; HEI3 modules without an official weight (FH4/FH5
// "Conférences"/"PPP", "Découverte des Domaines") are ungraded and
// left out.
export type UeModuleWeight = {
    match: string;
    module: string;
    weight: number;
};

// HEI4 S7/S8 (§5.3, §5.4): the OME UE keeps the same five modules and
// weights in both semesters.
const HEI4_OME_MODULES: UeModuleWeight[] = [
    { match: "OME1", module: "OME1", weight: 35 }, // Comptabilité analytique
    { match: "OME5", module: "OME5", weight: 35 }, // Stratégie d'entreprise
    { match: "OME6", module: "OME6", weight: 30 }, // Vente et négociation
    { match: "OME3", module: "OME3", weight: 40 }, // Lean Manufacturing
    { match: "OME4", module: "OME4", weight: 60 }, // Qualité et performance
];

// HL UE: Anglais 30, Éthique 40 or Géopolitique 40, PPP 20, plus a
// 10-weight module the guide names without any module code (Retour IB in
// S7, Introduction au Management in S8), so it stays unmatched. The SI
// UE (Projet Technique 70 / Management de projet 30 in S7, Projet
// Technique 100 in S8) is coded by label too and keeps the fallback.
const HEI4_S7_MODULES: UeModuleWeight[] = [
    ...HEI4_OME_MODULES,
    { match: "FH1", module: "FH1", weight: 30 },
    { match: "FH2", module: "FH2", weight: 10 },
    { match: "FH3", module: "FH3", weight: 40 },
    { match: "FH4", module: "FH4", weight: 40 },
];

const HEI4_S8_MODULES: UeModuleWeight[] = [
    ...HEI4_OME_MODULES,
    { match: "FH1", module: "FH1", weight: 30 },
    { match: "FH3", module: "FH3", weight: 40 },
    { match: "FH4", module: "FH4", weight: 40 },
];

// HEI5 (§5.5, §5.6): the guide only labels these modules — Gestion de
// production 55, Recherche opérationnelle 15, Simulation d'entreprise 30,
// Culture managériale 60, GRH et droit du travail 40 — with no module
// code, so the subjects keep the coefficient-mass averaging. The ECTS
// weights above still apply to the overall average.
const HEI5_MODULES: UeModuleWeight[] = [];

// ISEN3 (CIR3), 00914md.pdf: one entry per code keyword of each graded
// module, longest first so the substring match stays most-specific
// ("PROJ_ELEC_NUM" before "ELEC_NUM"). computeAverages resolves CIR3
// grades through resolveIsen3GradeModule (code + label, word
// boundaries) and only falls back to these entries.
function isen3ModuleWeights(semester: Isen3Semester): UeModuleWeight[] {
    return ISEN3_UES.filter((u) => u.semester === semester && !u.remediation)
        .flatMap((u) =>
            u.modules
                .filter((m) => !m.ungraded && m.weightInUe > 0)
                .flatMap((m) =>
                    m.codeKeywords.map((kw) => ({
                        match: normalizeIsen3Text(kw).trim().replace(/ /g, "_"),
                        module: m.id,
                        weight: m.weightInUe,
                    }))
                )
        )
        .sort((a, b) => b.match.length - a.match.length);
}

export type Isen3GradeModuleInfo = {
    subjectKey: string;
    module: string;
    weight: number;
    /** Remédiation, module non noté ou sans épreuve : hors moyenne. */
    ignored: boolean;
};

/**
 * Rattache une note ISEN3 à son module du barème officiel (code +
 * libellé Aurion). null si aucun module ne correspond.
 */
export function resolveIsen3GradeModule(
    grade: Grade
): Isen3GradeModuleInfo | null {
    const semester =
        getIsen3SemesterFromCode(grade.code) ??
        (semesterFromCode(grade.code) === 2 ? 6 : null) ??
        (semesterFromCode(grade.code) === 1 ? 5 : null);
    const match = findIsen3Module(
        `${grade.code} ${grade.name}`,
        semester ?? null
    );
    if (!match) return null;
    const { ue, module } = match;
    return {
        subjectKey: module.subjectKey ?? ue.subjectKey,
        module: module.id,
        weight: module.weightInUe,
        ignored:
            !!ue.remediation ||
            !!module.ungraded ||
            module.weightInUe <= 0 ||
            module.evals.length === 0,
    };
}

const ueModuleWeights: Record<
    UeClass,
    [UeModuleWeight[], UeModuleWeight[]] // [semester 1, semester 2]
> = {
    CIR1: [
        [
            // UE 1.1
            { match: "MATH1", module: "MATH1", weight: 40 },
            { match: "MATH2", module: "MATH2", weight: 40 },
            { match: "MATH_TP", module: "MATH_TP", weight: 20 },
            { match: "OPTIQUE", module: "OPTIQUE", weight: 25 },
            { match: "ELEC_TP", module: "ELEC_TP", weight: 25 },
            { match: "ELEC", module: "ELEC", weight: 50 },
            { match: "PROG1_TPA", module: "PROG1_TP", weight: 35 },
            { match: "INFO_PRAT", module: "PROG1_TP", weight: 35 },
            { match: "PROG1", module: "PROG1", weight: 15 },
            { match: "WEB", module: "WEB", weight: 50 },
            { match: "ANGLAIS", module: "ANGLAIS", weight: 50 },
            { match: "COMM", module: "COMM", weight: 50 },
        ],
        [
            // UE 1.2
            { match: "MATH3", module: "MATH3", weight: 40 },
            { match: "MATH4", module: "MATH4", weight: 40 },
            { match: "MATH_TP", module: "MATH_TP", weight: 20 },
            { match: "ELEC_TP", module: "ELEC_TP", weight: 20 },
            { match: "MECA", module: "MECA", weight: 50 },
            { match: "THERMO", module: "THERMO", weight: 30 },
            { match: "PROG2_TPC", module: "PROG2_TPC", weight: 15 },
            { match: "PROG2", module: "PROG2", weight: 50 },
            { match: "BDD", module: "BDD", weight: 10 },
            { match: "INFO_WEB", module: "WEB", weight: 25 },
            { match: "WEB", module: "WEB", weight: 25 },
            { match: "ANGLAIS", module: "ANGLAIS", weight: 50 },
            { match: "ECRIT", module: "ECRIT", weight: 10 },
            { match: "ORAL", module: "ORAL", weight: 10 },
            { match: "EPISTEMO", module: "EPISTEMO", weight: 20 },
            { match: "PROMOTION", module: "PROMOTION", weight: 10 },
            { match: "PROJ_INFO", module: "PROJ_INFO", weight: 14 },
            { match: "PROJ_ELEC", module: "PROJ_ELEC", weight: 14 },
        ],
    ],
    CIR2: [
        [
            // UE 1.3
            { match: "MATH5", module: "MATH5", weight: 40 },
            { match: "MATH6", module: "MATH6", weight: 40 },
            { match: "MATHS_TP", module: "MATHS_TP", weight: 20 },
            { match: "ELECMAG", module: "ELECMAG", weight: 70 },
            { match: "ELEC", module: "ELECMAG", weight: 70 },
            { match: "AUTOSEQ", module: "AUTOSEQ", weight: 30 },
            { match: "PROG3", module: "PROG3", weight: 70 },
            { match: "INFO_ARDUINO", module: "INFO_ARDUINO", weight: 30 },
            { match: "ANGLAIS", module: "ANGLAIS", weight: 35 },
            { match: "SCISOC", module: "SCISOC", weight: 30 },
            { match: "ECRIT", module: "ECRIT", weight: 10 },
            { match: "ORAL", module: "ORAL", weight: 10 },
            { match: "EPISTEMO", module: "EPISTEMO", weight: 15 },
            { match: "STAGE", module: "STAGE", weight: 100 },
        ],
        [
            // UE 1.4
            { match: "MATH7", module: "MATH7", weight: 40 },
            { match: "MATH8", module: "MATH8", weight: 40 },
            { match: "MATHS_TP", module: "MATHS_TP", weight: 20 },
            { match: "ONDES", module: "ONDES", weight: 30 },
            { match: "ELEC", module: "ELEC", weight: 40 },
            { match: "AUTOSEQ", module: "AUTOSEQ2", weight: 30 },
            { match: "PROG4", module: "PROG4", weight: 70 },
            { match: "WEB", module: "WEB", weight: 30 },
            { match: "ANGLAIS", module: "ANGLAIS", weight: 50 },
            { match: "COMP_REL", module: "COMP_REL", weight: 20 },
            { match: "INTERCULTUREL", module: "INTERCULTUREL", weight: 20 },
            { match: "PROMOTION", module: "PROMOTION", weight: 10 },
            { match: "ODD", module: "ODD", weight: 10 },
            { match: "PROJET", module: "PROJET", weight: 100 },
        ],
    ],
    H3: [
        [
            // HEI3 S5 — guide d'année FISE, §5.1
            // UE1–UE3 (CME, EEA, MFE): each student follows a single
            // module per UE per semester (menu- and group-dependent),
            // so one accumulator per UE with the full UE weight.
            { match: "CME", module: "CME", weight: 100 },
            { match: "EEA", module: "EEA", weight: 100 },
            { match: "MFE", module: "MFE", weight: 100 },
            // UE4 NDC — Analyse de données 100, or FrontEnd WEB 50 +
            // Objets connectés 50
            { match: "NDC6", module: "NDC6", weight: 100 },
            { match: "NDC1", module: "NDC1", weight: 50 },
            { match: "NDC3", module: "NDC3", weight: 50 },
            // UE5 OME — Économie 35, Marketing 35, Comptabilité 30 /
            // Enjeux des transitions 60, SST 20, Organisation 20
            { match: "OME1", module: "OME1", weight: 35 },
            { match: "OME2", module: "OME2", weight: 30 },
            { match: "OME3", module: "OME3", weight: 35 },
            { match: "OME4", module: "OME4", weight: 60 },
            { match: "OME6", module: "OME6", weight: 20 },
            { match: "OME9", module: "OME9", weight: 20 },
            // UE6 HL — Anglais 30, LV2-FLE 20, Compétences
            // relationnelles 25, Éthique or Décryptage 25. Anglais
            // renforcé (AR0*) takes the LV2 slot of francophone
            // students, hence the same 20 weight.
            { match: "FH1", module: "FH1", weight: 30 },
            { match: "FH2", module: "FH2", weight: 20 },
            { match: "AR0", module: "AR0", weight: 20 },
            { match: "FH3", module: "FH3", weight: 25 },
            { match: "FH6", module: "FH6", weight: 25 },
            { match: "FH7", module: "FH7", weight: 25 },
            // UE10 OT — IA 50, Cybersécurité 50
            { match: "_IA_", module: "IA", weight: 50 },
            { match: "CYBER", module: "CYBER", weight: 50 },
            { match: "OT1", module: "CYBER", weight: 50 },
            // UE8 Projet — Management de projet 35, Innovation/Design
            // Thinking 35, Projet Piste 30
            { match: "PRJ1", module: "PRJ1", weight: 35 },
            { match: "PRJ2", module: "PRJ2", weight: 35 },
            { match: "PRJ3", module: "PRJ3", weight: 30 },
            // UE7 IB — International Break 100
            { match: "BREAK", module: "IB", weight: 100 },
            { match: "_IB_", module: "IB", weight: 100 },
        ],
        [
            // HEI3 S6 — guide d'année FISE, §5.2. Same UE/module spread
            // as S5 (the OT and Projet UEs trade places between the two
            // student groups, which the keyword/module matches cover
            // unchanged); only the Internationalisation UE differs.
            { match: "CME", module: "CME", weight: 100 },
            { match: "EEA", module: "EEA", weight: 100 },
            { match: "MFE", module: "MFE", weight: 100 },
            { match: "NDC6", module: "NDC6", weight: 100 },
            { match: "NDC1", module: "NDC1", weight: 50 },
            { match: "NDC3", module: "NDC3", weight: 50 },
            { match: "OME1", module: "OME1", weight: 35 },
            { match: "OME2", module: "OME2", weight: 30 },
            { match: "OME3", module: "OME3", weight: 35 },
            { match: "OME4", module: "OME4", weight: 60 },
            { match: "OME6", module: "OME6", weight: 20 },
            { match: "OME9", module: "OME9", weight: 20 },
            { match: "FH1", module: "FH1", weight: 30 },
            { match: "FH2", module: "FH2", weight: 20 },
            { match: "AR0", module: "AR0", weight: 20 },
            { match: "FH3", module: "FH3", weight: 25 },
            { match: "FH6", module: "FH6", weight: 25 },
            { match: "FH7", module: "FH7", weight: 25 },
            { match: "_IA_", module: "IA", weight: 50 },
            { match: "CYBER", module: "CYBER", weight: 50 },
            { match: "OT1", module: "CYBER", weight: 50 },
            { match: "PRJ1", module: "PRJ1", weight: 35 },
            { match: "PRJ2", module: "PRJ2", weight: 35 },
            { match: "PRJ3", module: "PRJ3", weight: 30 },
            // UE7 Internationalisation — Communication interculturelle
            // 50 + Préparation IB 50 (a student who did the S5
            // International Break is graded on it instead)
            { match: "BREAK", module: "IB", weight: 100 },
            { match: "_IB_", module: "IB", weight: 50 },
            { match: "INTERCULTUR", module: "INTERCULTUR", weight: 50 },
        ],
    ],
    CIR3: [isen3ModuleWeights(5), isen3ModuleWeights(6)],
    H4: [HEI4_S7_MODULES, HEI4_S8_MODULES],
    H5: [HEI5_MODULES, HEI5_MODULES],
};

export function getUeModuleWeights(grades: Grade[]): UeModuleWeight[] | null {
    const cls = detectStudentClass(grades);
    if (!isUeClass(cls)) return null;
    return ueModuleWeights[cls][detectUeSemester(grades)];
}

export function getGradeBadgeInfoFromCode(
    code?: string | null
): GradeBadgeInfo | null {
    const rawCode = (code ?? "").trim();
    if (!rawCode) return null;

    const normalizedBase = rawCode
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ")
        .trim();

    const normalizedCode = normalizedBase.toUpperCase();
    const searchableCode = normalizedBase.toLowerCase();

    // ISEN3: the official barème decides the subject (its UE, or the
    // module's own subject such as Anglais within Humanités).
    if (isIsen3Code(rawCode)) {
        const isen3 = findIsen3Module(
            rawCode,
            getIsen3SemesterFromCode(rawCode)
        );
        if (isen3) {
            return {
                labelKey: isen3.module.subjectKey ?? isen3.ue.subjectKey,
                rawCode,
                normalizedCode,
            };
        }
    }

    const keywordMatch = gradeBadgeKeywordMap.find(({ keyword }) =>
        searchableCode.includes(keyword)
    );
    const labelKey = keywordMatch?.labelKey ?? "";

    return {
        labelKey,
        rawCode,
        normalizedCode,
    };
}
