import type { Grade } from "@/types/aurion";
import {
    ISEN3_UES,
    findIsen3Module,
    getIsen3SemesterFromCode,
    getIsen3Ues,
    isIsen3Code,
    isModuleInTrack,
    normalizeIsen3Text,
    type Isen3EvalSlot,
    type Isen3EvalType,
    type Isen3Module,
    type Isen3Semester,
    type Isen3Track,
    type Isen3Ue,
} from "@/lib/data/isen3-curriculum";
import { getGradeSemester } from "./grades";

// Moteur ISEN3 (1re année cycle ingénieur) : rapprochement des notes
// Aurion avec le barème officiel, moyennes réelles/simulées par module,
// UE et semestre, et note nécessaire sur les épreuves restantes pour
// atteindre un objectif.

export type SimulatedGradesMap = Record<string, number>;
export type ManualGradeAssignments = Record<string, string>;

const EPS = 1e-9;
const VALIDATION_THRESHOLD = 10;

/** Même clé que `getGradeKey` (unopened-grades) : date|code|name. */
export function getIsen3GradeKey(grade: Grade): string {
    return [grade.date, grade.code, grade.name].join("|");
}

export function parseValue(value: string | undefined | null): number | null {
    if (!value || value.trim() === "") return null;
    const n = parseFloat(value.replace(",", "."));
    return Number.isFinite(n) ? n : null;
}

function isArtifactGrade(grade: Grade): boolean {
    return Object.values(grade).every(
        (v) => (v ?? "").toString().trim() === ""
    );
}

// Codes d'autres classes : jamais rattachés à l'ISEN3, même au bon semestre.
const FOREIGN_CLASS_RE =
    /(CPG[12]_|_ISEN_A[1245]_|CIR[12](?![0-9])|CSI[1245](?![0-9])|_HEI_|_INGE_A[1245]_)/;

function gradeIsen3Semester(grade: Grade): Isen3Semester | null {
    const fromCode = getIsen3SemesterFromCode(grade.code);
    if (fromCode) return fromCode;
    // Un autre semestre explicite (_S3_, _PART1_…) n'est pas de l'ISEN3.
    if (/_S[1-9][0-9]?(?:_|$)/i.test(grade.code)) return null;
    const sem = getGradeSemester(grade)?.sem;
    if (sem === 1) return 5;
    if (sem === 2) return 6;
    return null;
}

// ---------------------------------------------------------------------------
// Détection de l'épreuve
// ---------------------------------------------------------------------------

const EVAL_TOKEN_RULES: Array<{ re: RegExp; type: Isen3EvalType }> = [
    { re: /^CC2$/, type: "CC2" },
    { re: /^(CC1?|CONTROLE)$/, type: "CC1" },
    { re: /^TP2$/, type: "TP2" },
    { re: /^(TP[0-9]*|TPA|TPB|TPC|TPS|PRATIQUE)$/, type: "TP1" },
    { re: /^(SOUT|SOUTENANCE|ORAL)$/, type: "SOUT" },
    { re: /^(PROJ|PROJET|RAPPORT)$/, type: "PROJ" },
    {
        re: /^(EI[0-9]*|INTERM|INTERMEDIAIRE|PART1|P1|DS1|MIDTERM)$/,
        type: "EI",
    },
    {
        re: /^(EF[0-9]*|FINAL|FINALE|PART2|P2|EXAM|EXAMEN|PART|PARTIEL|DS2)$/,
        type: "EF",
    },
];

function detectEvalTypes(
    normalized: string,
    module: Isen3Module
): Isen3EvalType[] {
    const found: Isen3EvalType[] = [];
    // Indices propres au module en priorité.
    if (module.evalCodeHints) {
        for (const [type, hints] of Object.entries(module.evalCodeHints)) {
            if (
                hints?.some((h) =>
                    normalized.includes(normalizeIsen3Text(h).trimEnd())
                )
            ) {
                found.push(type as Isen3EvalType);
            }
        }
    }
    for (const token of normalized.trim().split(" ")) {
        if (!token) continue;
        const rule = EVAL_TOKEN_RULES.find((r) => r.re.test(token));
        if (rule && !found.includes(rule.type)) found.push(rule.type);
    }
    return found;
}

function stripKeywords(normalized: string, keywords: string[]): string {
    let out = normalized;
    // Les plus longs d'abord pour ne pas laisser de fragments.
    for (const kw of [...keywords].sort((a, b) => b.length - a.length)) {
        out = out.split(` ${kw} `).join(" ");
        out = out.split(` ${kw}`).join(" ");
    }
    return out.replace(/\s+/g, " ");
}

function resolveSlot(
    grade: Grade,
    module: Isen3Module,
    keywords: string[]
): Isen3EvalSlot | null {
    const slots = module.evals;
    if (slots.length === 0) return null;
    const byType = (t: Isen3EvalType) => slots.find((s) => s.type === t);

    // Le code d'abord (plus structuré), puis le libellé.
    for (const source of [grade.code, grade.name]) {
        const normalized = stripKeywords(normalizeIsen3Text(source), keywords);
        for (const t of detectEvalTypes(normalized, module)) {
            const direct = byType(t);
            if (direct) return direct;
            if (t === "TP2" && byType("TP1")) return byType("TP1")!;
            if (t === "CC2" && !byType("CC1") && byType("CC2")) {
                return byType("CC2")!;
            }
        }
    }
    // Module à épreuve unique : aucune ambiguïté possible.
    return slots.length === 1 ? slots[0] : null;
}

// ---------------------------------------------------------------------------
// Rapprochement notes → épreuves
// ---------------------------------------------------------------------------

export function matchGradesToIsen3(
    grades: Grade[],
    semester: Isen3Semester,
    track: Isen3Track,
    manualAssignments?: ManualGradeAssignments
): {
    matchedBySlot: Record<string, Grade[]>;
    unmatchedGrades: Grade[];
    detectedTrack: Isen3Track | null;
} {
    const activeUes = getIsen3Ues(semester, track, true);
    const slotIds = new Set<string>();
    const matchedBySlot: Record<string, Grade[]> = {};
    for (const u of activeUes) {
        for (const m of u.modules) {
            if (m.ungraded) continue;
            for (const s of m.evals) {
                slotIds.add(s.id);
                matchedBySlot[s.id] = [];
            }
        }
    }

    const unmatchedGrades: Grade[] = [];
    const trackVotes = { prepa: 0, neo_cpge: 0 };

    // 1) Affectations manuelles (prioritaires) + candidats du semestre.
    const candidates: Grade[] = [];
    for (const grade of grades) {
        if (isArtifactGrade(grade)) continue;
        const manual = manualAssignments?.[getIsen3GradeKey(grade)];
        if (manual && slotIds.has(manual)) {
            matchedBySlot[manual].push(grade);
            continue;
        }
        if (gradeIsen3Semester(grade) !== semester) continue;
        if (
            !isIsen3Code(grade.code) &&
            FOREIGN_CLASS_RE.test(grade.code.toUpperCase())
        ) {
            continue;
        }
        candidates.push(grade);
    }

    // 2) Préférence aux notes marquées ISEN3/A3 : si elles existent, les
    // autres notes du semestre ne sont gardées que si elles tombent sur
    // un module ISEN3, et seulement pour la même année universitaire.
    const tagged = candidates.filter((g) => isIsen3Code(g.code));
    const taggedYears = new Set(
        tagged.map((g) => getGradeSemester(g)?.yearLabel ?? "")
    );
    const hasTagged = tagged.length > 0;

    for (const grade of candidates) {
        const isTagged = isIsen3Code(grade.code);
        if (
            hasTagged &&
            !isTagged &&
            !taggedYears.has(getGradeSemester(grade)?.yearLabel ?? "")
        ) {
            continue;
        }

        const match = findIsen3Module(`${grade.code} ${grade.name}`, semester);
        if (!match) {
            if (!hasTagged || isTagged) unmatchedGrades.push(grade);
            continue;
        }

        const { module } = match;
        if (module.track === "prepa") trackVotes.prepa++;
        if (module.track === "neo_cpge") trackVotes.neo_cpge++;

        if (module.ungraded || !isModuleInTrack(module, track)) {
            unmatchedGrades.push(grade);
            continue;
        }

        const slot = resolveSlot(grade, module, match.matchedKeywords);
        if (slot && slotIds.has(slot.id)) {
            matchedBySlot[slot.id].push(grade);
        } else {
            unmatchedGrades.push(grade);
        }
    }

    const detectedTrack: Isen3Track | null =
        trackVotes.prepa > trackVotes.neo_cpge
            ? "prepa"
            : trackVotes.neo_cpge > trackVotes.prepa
              ? "neo_cpge"
              : null;

    return { matchedBySlot, unmatchedGrades, detectedTrack };
}

// ---------------------------------------------------------------------------
// Moyennes et prédictions
// ---------------------------------------------------------------------------

export type TargetPrediction = {
    target: number;
    needed: number | null;
    remainingWeightPct: number;
    status: "already_secured" | "achievable" | "impossible" | "no_remaining";
};

export type EvaluatedSlot = {
    slot: Isen3EvalSlot;
    matchedGrades: Grade[];
    realAverage: number | null;
    simulatedValue: number | null;
    effectiveValue: number | null;
    isSimulated: boolean;
};

export type EvaluatedModule = {
    module: Isen3Module;
    slots: EvaluatedSlot[];
    realAverage: number | null;
    predictedAverage: number | null;
    completionPct: number;
};

export type EvaluatedUe = {
    ue: Isen3Ue;
    modules: EvaluatedModule[];
    realAverage: number | null;
    predictedAverage: number | null;
    status: "validated" | "at_risk" | "pending";
    predictedStatus: "validated" | "at_risk" | "pending";
    earnedEctsReal: number;
    earnedEctsPredicted: number;
    predictionForTarget: TargetPrediction;
};

export type Isen3SemesterSummary = {
    semester: Isen3Semester;
    track: Isen3Track;
    ues: EvaluatedUe[];
    totalEcts: number;
    earnedEctsReal: number;
    earnedEctsPredicted: number;
    realAverage: number | null;
    predictedAverage: number | null;
    semesterPrediction: TargetPrediction;
};

/** Épreuve pondérée par sa part dans l'ensemble considéré (UE ou semestre). */
type WeightedSlot = {
    share: number;
    real: number | null;
    effective: number | null;
};

function clampGrade(v: number): number {
    return Math.min(20, Math.max(0, v));
}

/** Moyenne des notes rattachées à une épreuve, pondérée par le
 * coefficient Aurion (1 par défaut). */
function averageOfGrades(grades: Grade[]): number | null {
    let sum = 0;
    let coefSum = 0;
    for (const g of grades) {
        const value = parseValue(g.grade);
        if (value === null) continue;
        const rawCoef = parseValue(g.coefficient);
        const coef = rawCoef !== null && rawCoef > 0 ? rawCoef : 1;
        sum += value * coef;
        coefSum += coef;
    }
    return coefSum > 0 ? sum / coefSum : null;
}

function weightedAverage(
    slots: WeightedSlot[],
    pick: (s: WeightedSlot) => number | null
): number | null {
    let sum = 0;
    let share = 0;
    for (const s of slots) {
        const v = pick(s);
        if (v === null) continue;
        sum += s.share * v;
        share += s.share;
    }
    return share > EPS ? sum / share : null;
}

/**
 * Note moyenne nécessaire sur les épreuves sans note pour atteindre
 * `target` : needed = (target·total − Σ share·note) / Σ share(vides).
 * `total` vaut 1 quand toutes les parts sont normalisées.
 */
function predictTarget(
    slots: WeightedSlot[],
    target: number
): TargetPrediction {
    let total = 0;
    let weightedFilled = 0;
    let remainingShare = 0;
    for (const s of slots) {
        total += s.share;
        if (s.effective === null) remainingShare += s.share;
        else weightedFilled += s.share * s.effective;
    }
    const remainingWeightPct = total > EPS ? (remainingShare / total) * 100 : 0;

    if (remainingShare <= EPS) {
        const avg = total > EPS ? weightedFilled / total : null;
        return {
            target,
            needed: null,
            remainingWeightPct,
            status:
                avg !== null && avg >= target - EPS
                    ? "already_secured"
                    : "no_remaining",
        };
    }

    const needed = (target * total - weightedFilled) / remainingShare;
    if (needed <= EPS) {
        return {
            target,
            needed: 0,
            remainingWeightPct,
            status: "already_secured",
        };
    }
    if (needed > 20 + EPS) {
        return { target, needed, remainingWeightPct, status: "impossible" };
    }
    return { target, needed, remainingWeightPct, status: "achievable" };
}

function statusFor(
    slots: WeightedSlot[],
    pick: (s: WeightedSlot) => number | null
): "validated" | "at_risk" | "pending" {
    if (slots.length === 0) return "pending";
    const filled = slots.filter((s) => pick(s) !== null);
    if (filled.length === 0) return "pending";
    const avg = weightedAverage(slots, pick);
    if (filled.length === slots.length) {
        return avg !== null && avg >= VALIDATION_THRESHOLD - EPS
            ? "validated"
            : "at_risk";
    }
    // Partiel : validée d'avance si même 0 partout suffit, en danger si
    // même 20 partout ne suffit pas.
    const projected = slots.map((s) => ({
        ...s,
        effective: pick(s),
    }));
    const p = predictTarget(projected, VALIDATION_THRESHOLD);
    if (p.status === "already_secured") return "validated";
    if (p.status === "impossible") return "at_risk";
    return "pending";
}

function isGradedModule(m: Isen3Module): boolean {
    return !m.ungraded && m.weightInUe > 0 && m.evals.length > 0;
}

function evaluateUe(
    u: Isen3Ue,
    matchedBySlot: Record<string, Grade[]>,
    simulated: SimulatedGradesMap | undefined,
    target: number
): { evaluated: EvaluatedUe; weighted: WeightedSlot[] } {
    const graded = u.modules.filter(isGradedModule);
    const moduleWeightSum = graded.reduce((acc, m) => acc + m.weightInUe, 0);
    const weighted: WeightedSlot[] = [];

    const modules: EvaluatedModule[] = u.modules.map((m) => {
        const slotWeightSum = m.evals.reduce((acc, s) => acc + s.weight, 0);
        const slots: EvaluatedSlot[] = m.evals.map((slot) => {
            const matchedGrades = matchedBySlot[slot.id] ?? [];
            const realAverage = averageOfGrades(matchedGrades);
            const rawSim = simulated?.[slot.id];
            const simulatedValue =
                typeof rawSim === "number" && Number.isFinite(rawSim)
                    ? clampGrade(rawSim)
                    : null;
            const effectiveValue = realAverage ?? simulatedValue;
            return {
                slot,
                matchedGrades,
                realAverage,
                simulatedValue,
                effectiveValue,
                isSimulated: realAverage === null && simulatedValue !== null,
            };
        });

        if (!isGradedModule(m) || slotWeightSum <= 0) {
            return {
                module: m,
                slots,
                realAverage: null,
                predictedAverage: null,
                completionPct: 0,
            };
        }

        const inModule: WeightedSlot[] = slots.map((s) => ({
            share: s.slot.weight / slotWeightSum,
            real: s.realAverage,
            effective: s.effectiveValue,
        }));
        for (const s of inModule) {
            weighted.push({
                ...s,
                share: (m.weightInUe / moduleWeightSum) * s.share,
            });
        }
        const completed = inModule
            .filter((s) => s.real !== null)
            .reduce((acc, s) => acc + s.share, 0);

        return {
            module: m,
            slots,
            realAverage: weightedAverage(inModule, (s) => s.real),
            predictedAverage: weightedAverage(inModule, (s) => s.effective),
            completionPct: completed * 100,
        };
    });

    const status = statusFor(weighted, (s) => s.real);
    const predictedStatus = statusFor(weighted, (s) => s.effective);
    const scoringUe = u.ects > 0 && weighted.length > 0;

    return {
        weighted,
        evaluated: {
            ue: u,
            modules,
            realAverage: weightedAverage(weighted, (s) => s.real),
            predictedAverage: weightedAverage(weighted, (s) => s.effective),
            status,
            predictedStatus,
            earnedEctsReal: scoringUe && status === "validated" ? u.ects : 0,
            earnedEctsPredicted:
                scoringUe && predictedStatus === "validated" ? u.ects : 0,
            predictionForTarget: predictTarget(weighted, target),
        },
    };
}

export function computeIsen3Summary(params: {
    grades: Grade[];
    semester: Isen3Semester;
    track: Isen3Track;
    includeRemediation?: boolean;
    simulated?: SimulatedGradesMap;
    manualAssignments?: ManualGradeAssignments;
    targetAverage?: number;
    ueTargets?: Record<string, number>;
}): Isen3SemesterSummary & {
    unmatchedGrades: Grade[];
    detectedTrack: Isen3Track | null;
} {
    const {
        grades,
        semester,
        track,
        includeRemediation = false,
        simulated,
        manualAssignments,
        targetAverage = VALIDATION_THRESHOLD,
        ueTargets,
    } = params;

    const { matchedBySlot, unmatchedGrades, detectedTrack } =
        matchGradesToIsen3(grades, semester, track, manualAssignments);

    const ues = getIsen3Ues(semester, track, includeRemediation);
    const evaluations = ues.map((u) =>
        evaluateUe(
            u,
            matchedBySlot,
            simulated,
            ueTargets?.[u.id] ?? VALIDATION_THRESHOLD
        )
    );

    // Semestre : chaque part d'UE est pondérée par ses ECTS / total.
    const scoring = evaluations.filter(
        (e) => e.evaluated.ue.ects > 0 && e.weighted.length > 0
    );
    const totalEcts = scoring.reduce((acc, e) => acc + e.evaluated.ue.ects, 0);
    const semesterSlots: WeightedSlot[] =
        totalEcts > 0
            ? scoring.flatMap((e) =>
                  e.weighted.map((s) => ({
                      ...s,
                      share: s.share * (e.evaluated.ue.ects / totalEcts),
                  }))
              )
            : [];

    const evaluatedUes = evaluations.map((e) => e.evaluated);

    return {
        semester,
        track,
        ues: evaluatedUes,
        totalEcts,
        earnedEctsReal: evaluatedUes.reduce((a, u) => a + u.earnedEctsReal, 0),
        earnedEctsPredicted: evaluatedUes.reduce(
            (a, u) => a + u.earnedEctsPredicted,
            0
        ),
        realAverage: weightedAverage(semesterSlots, (s) => s.real),
        predictedAverage: weightedAverage(semesterSlots, (s) => s.effective),
        semesterPrediction: predictTarget(semesterSlots, targetAverage),
        unmatchedGrades,
        detectedTrack,
    };
}

/**
 * Note moyenne requise sur les épreuves sans note Aurion réelle de l'UE pour
 * atteindre `target`, avec la liste des slots restants à pré-remplir.
 * Retourne `null` s'il n'y a aucune épreuve restante à simuler.
 */
export function computeNeededGradeForUe(
    ue: EvaluatedUe,
    target: number
): { needed: number; remainingSlotIds: string[] } | null {
    const graded = ue.modules.filter((m) => isGradedModule(m.module));
    const moduleWeightSum = graded.reduce(
        (acc, m) => acc + m.module.weightInUe,
        0
    );
    if (moduleWeightSum <= 0) return null;

    let realWeightedSum = 0;
    let remainingShare = 0;
    const remainingSlotIds: string[] = [];

    for (const m of graded) {
        const slotWeightSum = m.slots.reduce(
            (acc, s) => acc + s.slot.weight,
            0
        );
        if (slotWeightSum <= 0) continue;
        for (const s of m.slots) {
            const share =
                (m.module.weightInUe / moduleWeightSum) *
                (s.slot.weight / slotWeightSum);
            if (s.realAverage !== null) {
                realWeightedSum += share * s.realAverage;
            } else {
                remainingShare += share;
                remainingSlotIds.push(s.slot.id);
            }
        }
    }

    if (remainingShare <= EPS || remainingSlotIds.length === 0) return null;

    return {
        needed: (target - realWeightedSum) / remainingShare,
        remainingSlotIds,
    };
}

// ---------------------------------------------------------------------------
// Données de démonstration
// ---------------------------------------------------------------------------

type DemoSpec = {
    date: string;
    code: string;
    name: string;
    grade: number;
    coefficient: number;
    average: number;
    min: number;
    max: number;
};

function toDemoGrade(d: DemoSpec): Grade {
    const fmt = (n: number) => n.toFixed(2).replace(".", ",");
    return {
        date: d.date,
        code: d.code,
        name: d.name,
        grade: fmt(d.grade),
        coefficient: String(d.coefficient),
        average: fmt(d.average),
        min: fmt(d.min),
        max: fmt(d.max),
        median: fmt(d.average + 0.25),
        standardDeviation: fmt(Math.max(1.5, (d.max - d.min) / 4)),
        comment: "",
    };
}

/**
 * Jeu réaliste de notes Aurion ISEN3 pour la démo : les épreuves finales
 * (EF) et plusieurs soutenances/projets restent vides pour illustrer
 * l'auto-remplissage du tableau et la prédiction des notes manquantes.
 */
export function createIsen3DemoGrades(
    semester: Isen3Semester,
    track: Isen3Track
): Grade[] {
    const p = "2627_ISEN_A3";
    const specs: DemoSpec[] =
        semester === 5
            ? [
                  {
                      date: "02/10/2026",
                      code: `${p}_S5_MODELISATION_TP1`,
                      name: "Modélisation de systèmes - TP",
                      grade: 14.5,
                      coefficient: 40,
                      average: 12.8,
                      min: 6,
                      max: 18.5,
                  },
                  {
                      date: "16/10/2026",
                      code: `${p}_S5_MODELISATION_EI`,
                      name: "Modélisation de systèmes - Épreuve intermédiaire",
                      grade: 11,
                      coefficient: 10,
                      average: 10.4,
                      min: 3.5,
                      max: 17,
                  },
                  {
                      date: "09/10/2026",
                      code: `${p}_S5_ROBOTIQUE_TP1`,
                      name: "Introduction à la robotique - TP",
                      grade: 15,
                      coefficient: 20,
                      average: 13.6,
                      min: 8,
                      max: 19,
                  },
                  {
                      date: "23/10/2026",
                      code: `${p}_S5_AUTOMATIQUE_EI`,
                      name: "Automatique - Épreuve intermédiaire",
                      grade: 8.5,
                      coefficient: 30,
                      average: 9.7,
                      min: 2,
                      max: 17.5,
                  },
                  {
                      date: "21/10/2026",
                      code: `${p}_S5_MECA_QUANTIQUE_EI`,
                      name: "Mécanique quantique - Épreuve intermédiaire",
                      grade: 9.25,
                      coefficient: 40,
                      average: 9.9,
                      min: 1.5,
                      max: 18,
                  },
                  {
                      date: "06/11/2026",
                      code: `${p}_S5_ELEC_NUM_EI`,
                      name: "Électronique numérique - Épreuve intermédiaire",
                      grade: 12.75,
                      coefficient: 30,
                      average: 11.2,
                      min: 4,
                      max: 19,
                  },
                  {
                      date: "13/11/2026",
                      code: `${p}_S5_ELEC_NUM_TP1`,
                      name: "Électronique numérique - TP 1",
                      grade: 16,
                      coefficient: 10,
                      average: 14.1,
                      min: 9,
                      max: 20,
                  },
                  {
                      date: "27/11/2026",
                      code: `${p}_S5_ELEC_NUM_TP2`,
                      name: "Électronique numérique - TP 2",
                      grade: 13.5,
                      coefficient: 10,
                      average: 13.3,
                      min: 7,
                      max: 19,
                  },
                  {
                      date: "20/11/2026",
                      code: `${p}_S5_BDD_TP1`,
                      name: "Base de données - TP",
                      grade: 17,
                      coefficient: 40,
                      average: 14.6,
                      min: 9.5,
                      max: 19.5,
                  },
                  track === "prepa"
                      ? {
                            date: "30/10/2026",
                            code: `${p}_S5_PYTHON_EI`,
                            name: "Langage interprété - Épreuve intermédiaire",
                            grade: 14,
                            coefficient: 30,
                            average: 12.2,
                            min: 5,
                            max: 19,
                        }
                      : {
                            date: "30/10/2026",
                            code: `${p}_S5_PROG_C_EI`,
                            name: "Programmation procédurale - Épreuve intermédiaire",
                            grade: 10.5,
                            coefficient: 30,
                            average: 10.9,
                            min: 2.5,
                            max: 18.5,
                        },
                  {
                      date: "18/11/2026",
                      code: `${p}_S5_ANGLAIS_CC1`,
                      name: "Anglais - Contrôle continu 1",
                      grade: 13,
                      coefficient: 50,
                      average: 12.5,
                      min: 7,
                      max: 18,
                  },
                  {
                      date: "25/11/2026",
                      code: `${p}_S5_DECRYPTAGE_CC1`,
                      name: "Décryptage de l'information - CC",
                      grade: 15.5,
                      coefficient: 100,
                      average: 13.9,
                      min: 8,
                      max: 18,
                  },
              ]
            : [
                  {
                      date: "12/02/2027",
                      code: `${p}_S6_SIGNAL_EI`,
                      name: "Analyse des signaux - Épreuve intermédiaire",
                      grade: 10.5,
                      coefficient: 30,
                      average: 10.1,
                      min: 2,
                      max: 18,
                  },
                  {
                      date: "26/02/2027",
                      code: `${p}_S6_ANALYSE_FREQ_TP1`,
                      name: "Outils pour l'analyse fréquentielle - TP",
                      grade: 14,
                      coefficient: 40,
                      average: 13.2,
                      min: 7.5,
                      max: 19,
                  },
                  {
                      date: "05/03/2027",
                      code: `${p}_S6_PROJ_ELEC_NUM_CC1`,
                      name: "Projet d'électronique numérique - CC",
                      grade: 15,
                      coefficient: 50,
                      average: 13.8,
                      min: 8,
                      max: 19,
                  },
                  {
                      date: "10/03/2027",
                      code: `${p}_S6_SEMICONDUCTEURS_EI`,
                      name: "Physique des semi-conducteurs 1 - Épreuve intermédiaire",
                      grade: 7.5,
                      coefficient: 40,
                      average: 9.1,
                      min: 1,
                      max: 17,
                  },
                  {
                      date: "17/03/2027",
                      code: `${p}_S6_ELEC_ANALOG_EI`,
                      name: "Électronique analogique - Épreuve intermédiaire",
                      grade: 11.5,
                      coefficient: 30,
                      average: 10.6,
                      min: 3,
                      max: 18.5,
                  },
                  {
                      date: "24/03/2027",
                      code: `${p}_S6_ELEC_ANALOG_TP1`,
                      name: "Électronique analogique - TP",
                      grade: 16.5,
                      coefficient: 20,
                      average: 14.4,
                      min: 9,
                      max: 20,
                  },
                  {
                      date: "31/03/2027",
                      code: `${p}_S6_RESEAUX_EF`,
                      name: "Réseaux - Examen final",
                      grade: 12,
                      coefficient: 100,
                      average: 11.3,
                      min: 4,
                      max: 18,
                  },
                  track === "prepa"
                      ? {
                            date: "02/04/2027",
                            code: `${p}_S6_DEVOPS_TP1`,
                            name: "DevOps - TP",
                            grade: 17.5,
                            coefficient: 40,
                            average: 15.2,
                            min: 10,
                            max: 20,
                        }
                      : {
                            date: "02/04/2027",
                            code: `${p}_S6_PROG_OBJET_TP1`,
                            name: "Programmation objet - TP",
                            grade: 13.5,
                            coefficient: 40,
                            average: 12.9,
                            min: 6,
                            max: 19,
                        },
                  {
                      date: "07/04/2027",
                      code: `${p}_S6_ANGLAIS_CC1`,
                      name: "Anglais - Contrôle continu 1",
                      grade: 12.5,
                      coefficient: 50,
                      average: 12.7,
                      min: 6.5,
                      max: 18,
                  },
                  {
                      date: "09/04/2027",
                      code: `${p}_S6_ETHIQUE_CC1`,
                      name: "Éthique - CC",
                      grade: 14,
                      coefficient: 100,
                      average: 13.4,
                      min: 8,
                      max: 18,
                  },
                  {
                      date: "14/04/2027",
                      code: `${p}_S6_COMPTABILITE_EF`,
                      name: "Comptabilité - Examen final",
                      grade: 9,
                      coefficient: 100,
                      average: 10.2,
                      min: 2.5,
                      max: 18,
                  },
                  {
                      date: "16/04/2027",
                      code: `${p}_S6_GESTION_PROJET_CC1`,
                      name: "Gestion de projet - CC",
                      grade: 13,
                      coefficient: 40,
                      average: 12.6,
                      min: 7,
                      max: 17.5,
                  },
              ];
    return specs.map(toDemoGrade);
}

/** Toutes les épreuves (tous semestres/filières), utile pour valider des
 * affectations manuelles persistées. */
export function getAllIsen3SlotIds(): string[] {
    return ISEN3_UES.flatMap((u) =>
        u.modules.flatMap((m) => m.evals.map((s) => s.id))
    );
}
