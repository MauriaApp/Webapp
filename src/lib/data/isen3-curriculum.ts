// Barème officiel ISEN 3e année (1re année du cycle ingénieur, ex-CIR3).
// Source : « Guide de formation 1ère année cycle Ingénieur ISEN
// 2026-2027 » (00914md.pdf) — UEs, ECTS, poids des modules dans l'UE et
// poids des épreuves dans le module.
//
// `label` est le libellé officiel français de secours ; l'UI traduit via
// les IDs stables `isen3Page.ues.<ueId>` et `isen3Page.modules.<moduleId>`
// (aucun point dans les IDs, pour ne pas casser les clés i18next).
//
// `codeKeywords` sert au rapprochement automatique des notes Aurion
// (code + libellé). Les mots-clés sont normalisés (sans accents,
// majuscules, ponctuation → espace) et doivent commencer à une frontière
// de mot : « ROBOT » reconnaît ROBOTIQUE, « OBJET » ne reconnaît pas
// PROJET. Le mot-clé le plus long l'emporte, ce qui départage les
// homonymes (Projet d'électronique numérique / Électronique numérique,
// Gestion de projet / Projet d'informatique / Projet de fin d'année).

export type Isen3Semester = 5 | 6;
export type Isen3Track = "prepa" | "neo_cpge";
export type Isen3EvalType =
    "EI" | "EF" | "CC1" | "CC2" | "TP1" | "TP2" | "SOUT" | "PROJ";

export type Isen3EvalSlot = { id: string; type: Isen3EvalType; weight: number };

export type Isen3Module = {
    id: string;
    ueId: string;
    label: string;
    weightInUe: number;
    track?: Isen3Track | "neo_only";
    ungraded?: boolean;
    evals: Isen3EvalSlot[];
    codeKeywords: string[];
    evalCodeHints?: Partial<Record<Isen3EvalType, string[]>>;
    /** Matière de la page notes quand elle diffère de celle de l'UE
     * (ex. Anglais dans l'UE Humanités). */
    subjectKey?: string;
};

export type Isen3Ue = {
    id: string;
    code: string;
    label: string;
    ects: number;
    semester: Isen3Semester;
    remediation?: boolean;
    subjectKey: string;
    modules: Isen3Module[];
};

/** Marqueurs de classe présents dans les codes Aurion ISEN3 / CIR3 / CSI3. */
export const ISEN3_CLASS_MARKERS = [
    "_ISEN_INGE_A3_",
    "_ISEN_A3_",
    "_ISEN_CIR3_",
    "_ISEN_CSI3_",
    "ISEN3",
    "CIR3",
    "CSI3",
] as const;

// ---------------------------------------------------------------------------
// Construction compacte des données
// ---------------------------------------------------------------------------

type EvalSpec = Partial<Record<Isen3EvalType, number>>;

type ModuleSpec = {
    id: string;
    label: string;
    weight?: number;
    track?: Isen3Track | "neo_only";
    ungraded?: boolean;
    evals?: EvalSpec;
    keywords: string[];
    evalCodeHints?: Partial<Record<Isen3EvalType, string[]>>;
    subjectKey?: string;
};

const EVAL_ORDER: Isen3EvalType[] = [
    "EI",
    "EF",
    "CC1",
    "CC2",
    "TP1",
    "TP2",
    "SOUT",
    "PROJ",
];

function ue(meta: Omit<Isen3Ue, "modules">, modules: ModuleSpec[]): Isen3Ue {
    return {
        ...meta,
        modules: modules.map((m) => ({
            id: m.id,
            ueId: meta.id,
            label: m.label,
            weightInUe: m.ungraded ? 0 : (m.weight ?? 0),
            ...(m.track ? { track: m.track } : {}),
            ...(m.ungraded ? { ungraded: true } : {}),
            evals: EVAL_ORDER.filter((t) => (m.evals?.[t] ?? 0) > 0).map(
                (t) => ({
                    id: `${m.id}_${t.toLowerCase()}`,
                    type: t,
                    weight: m.evals![t]!,
                })
            ),
            codeKeywords: m.keywords,
            ...(m.evalCodeHints ? { evalCodeHints: m.evalCodeHints } : {}),
            ...(m.subjectKey ? { subjectKey: m.subjectKey } : {}),
        })),
    };
}

const S = {
    maths: "gradesPage.subjects.maths",
    physics: "gradesPage.subjects.physics",
    sii: "gradesPage.subjects.sii",
    computerScience: "gradesPage.subjects.computerScience",
    english: "gradesPage.subjects.english",
    fhs: "gradesPage.subjects.fhs",
    international: "gradesPage.subjects.international",
    eea: "gradesPage.subjects.eea",
    ome: "gradesPage.subjects.ome",
    projet: "gradesPage.subjects.projet",
} as const;

const PPP_KEYWORDS = [
    "PROJET PERSONNEL ET PROFESSIONNEL",
    "PROJET PERSONNEL",
    "PROJ PERSO",
    "PPP",
];

const ANGLAIS_KEYWORDS = ["ANGLAIS", "ENGLISH", "ANGL"];

// ---------------------------------------------------------------------------
// Semestre 5 — 30 ECTS (hors remédiation)
// ---------------------------------------------------------------------------

const S5_UES: Isen3Ue[] = [
    ue(
        {
            id: "ue_1_5_0",
            code: "UE1.5.0",
            label: "Remédiation",
            ects: 0,
            semester: 5,
            remediation: true,
            subjectKey: S.maths,
        },
        [
            {
                id: "s5_remediation_maths",
                label: "Mathématiques (Néo Non prépa)",
                track: "neo_only",
                keywords: [
                    "REMEDIATION MATH",
                    "REMED MATH",
                    "MATHEMATIQUES",
                    "MATHS",
                    "MATH",
                ],
            },
            {
                id: "s5_remediation_comp_rel",
                label: "Compétences relationnelles (Néo)",
                track: "neo_only",
                subjectKey: S.fhs,
                keywords: [
                    "COMPETENCES RELATIONNELLES",
                    "COMP RELATIONNELLES",
                    "COMP REL",
                    "COMPREL",
                ],
            },
        ]
    ),
    ue(
        {
            id: "ue_1_5_1",
            code: "UE1.5.1",
            label: "Systèmes automatiques et robotiques",
            ects: 7,
            semester: 5,
            subjectKey: S.sii,
        },
        [
            {
                id: "s5_modelisation",
                label: "Modélisation de systèmes déterministes et aléatoires",
                weight: 40,
                evals: { EI: 10, EF: 50, TP1: 40 },
                keywords: [
                    "MODELISATION DE SYSTEMES DETERMINISTES ET ALEATOIRES",
                    "MODELISATION DE SYSTEMES",
                    "MODELISATION SYSTEMES",
                    "SYSTEMES DETERMINISTES",
                    "DETERMINISTE",
                    "ALEATOIRE",
                    "MODELISATION",
                    "MOD SYS",
                    "MODSYS",
                    "MODELI",
                    "MSDA",
                ],
            },
            {
                id: "s5_robotique",
                label: "Introduction à la robotique",
                weight: 30,
                evals: { EI: 30, EF: 50, TP1: 20 },
                keywords: [
                    "INTRODUCTION A LA ROBOTIQUE",
                    "INTRO ROBOTIQUE",
                    "INTRO ROBOT",
                    "ROBOTIQUE",
                    "ROBOT",
                ],
            },
            {
                id: "s5_automatique",
                label: "Automatique",
                weight: 30,
                evals: { EI: 30, EF: 50, TP1: 20 },
                keywords: ["AUTOMATIQUE", "AUTOMAT", "AUTOM", "ASSERV"],
            },
        ]
    ),
    ue(
        {
            id: "ue_1_5_2",
            code: "UE1.5.2",
            label: "Électronique & Nanosciences - Fondamentaux",
            ects: 9,
            semester: 5,
            subjectKey: S.physics,
        },
        [
            {
                id: "s5_meca_quantique",
                label: "Mécanique quantique",
                weight: 40,
                evals: { EI: 40, EF: 60 },
                keywords: [
                    "MECANIQUE QUANTIQUE",
                    "MECA QUANTIQUE",
                    "MECA QUANT",
                    "MECAQ",
                    "MECA Q",
                    "QUANTIQUE",
                    "QUANTUM",
                ],
            },
            {
                id: "s5_elec_numerique",
                label: "Électronique numérique",
                weight: 60,
                evals: { EI: 30, EF: 50, TP1: 10, TP2: 10 },
                keywords: [
                    "ELECTRONIQUE NUMERIQUE",
                    "ELEC NUMERIQUE",
                    "ELEC NUM",
                    "ELECNUM",
                    "ELN",
                    "ELEC",
                ],
            },
        ]
    ),
    ue(
        {
            id: "ue_1_5_3",
            code: "UE1.5.3",
            label: "Informatique",
            ects: 5,
            semester: 5,
            subjectKey: S.computerScience,
        },
        [
            {
                id: "s5_intro_ia",
                label: "Introduction à l'Intelligence Artificielle",
                weight: 30,
                evals: { EF: 100 },
                keywords: [
                    "INTRODUCTION A L INTELLIGENCE ARTIFICIELLE",
                    "INTELLIGENCE ARTIFICIELLE",
                    "MACHINE LEARNING",
                    "INTRO IA",
                    "IIA",
                    "IA",
                ],
            },
            {
                id: "s5_bdd",
                label: "Base de données",
                weight: 20,
                evals: { EF: 60, TP1: 40 },
                keywords: [
                    "BASES DE DONNEES",
                    "BASE DE DONNEES",
                    "BASE DONNEES",
                    "BDD",
                    "SQL",
                    "BD",
                ],
            },
            {
                id: "s5_langage_interprete",
                label: "Langage interprété",
                weight: 50,
                track: "prepa",
                evals: { EI: 30, EF: 50, TP1: 20 },
                keywords: [
                    "LANGAGE INTERPRETE",
                    "LANGUAGE INTERPRETE",
                    "LANGAGES INTERPRETES",
                    "LANG INTERP",
                    "LANGI",
                    "INTERPRETE",
                    "PYTHON",
                ],
            },
            {
                id: "s5_prog_procedurale",
                label: "Programmation procédurale",
                weight: 50,
                track: "neo_cpge",
                evals: { EI: 30, EF: 50, TP1: 20 },
                keywords: [
                    "PROGRAMMATION PROCEDURALE",
                    "PROG PROCEDURALE",
                    "PROG PROC",
                    "PROCEDURAL",
                    "LANGAGE C",
                    "PROG C",
                    "PROGP",
                ],
            },
        ]
    ),
    ue(
        {
            id: "ue_1_5_4",
            code: "UE1.5.4",
            label: "Humanités, Langues",
            ects: 3,
            semester: 5,
            subjectKey: S.english,
        },
        [
            {
                id: "s5_anglais",
                label: "Anglais",
                weight: 100,
                evals: { CC1: 50, CC2: 30, TP1: 20 },
                keywords: ANGLAIS_KEYWORDS,
                subjectKey: S.english,
            },
            {
                id: "s5_ppp",
                label: "Projet Personnel et Professionnel",
                ungraded: true,
                keywords: PPP_KEYWORDS,
            },
        ]
    ),
    ue(
        {
            id: "ue_1_5_5",
            code: "UE1.5.5",
            label: "Responsabilité Sociale et Environnementale",
            ects: 4,
            semester: 5,
            subjectKey: S.fhs,
        },
        [
            {
                id: "s5_decryptage_info",
                label: "Décryptage de l'information",
                weight: 30,
                evals: { CC1: 100 },
                keywords: [
                    "DECRYPTAGE DE L INFORMATION",
                    "DECRYPTAGE INFO",
                    "DECRYPTAGE",
                    "DECRYPT",
                ],
            },
            {
                id: "s5_enjeu_transitions",
                label: "Enjeu des transitions",
                weight: 70,
                evals: { CC1: 10, CC2: 90 },
                keywords: [
                    "ENJEUX DES TRANSITIONS",
                    "ENJEU DES TRANSITIONS",
                    "ENJEU TRANSITION",
                    "TRANSITION",
                    "ENJEU",
                ],
            },
        ]
    ),
    ue(
        {
            id: "ue_1_5_6",
            code: "UE1.5.6",
            label: "Interculturel",
            ects: 2,
            semester: 5,
            subjectKey: S.international,
        },
        [
            {
                id: "s5_international_break",
                label: "International Break",
                weight: 100,
                evals: { SOUT: 100 },
                keywords: ["INTERNATIONAL BREAK", "INTER BREAK", "BREAK", "IB"],
            },
        ]
    ),
];

// ---------------------------------------------------------------------------
// Semestre 6 — 30 ECTS
// ---------------------------------------------------------------------------

const S6_UES: Isen3Ue[] = [
    ue(
        {
            id: "ue_1_6_1",
            code: "UE1.6.1",
            label: "Traitement de signal",
            ects: 4,
            semester: 6,
            subjectKey: S.eea,
        },
        [
            {
                id: "s6_analyse_signaux",
                label: "Analyse des signaux",
                weight: 50,
                evals: { EI: 30, EF: 50, TP1: 20 },
                keywords: [
                    "ANALYSE DES SIGNAUX",
                    "ANALYSE SIGNAUX",
                    "ANALYSE SIGNAL",
                    "ANA SIGNAL",
                    "TRAITEMENT DU SIGNAL",
                    "TRAITEMENT SIGNAL",
                    "SIGNAUX",
                    "SIGNAL",
                    "ASIG",
                ],
            },
            {
                id: "s6_analyse_frequentielle",
                label: "Outils pour l'analyse fréquentielle",
                weight: 50,
                evals: { EF: 60, TP1: 40 },
                keywords: [
                    "OUTILS POUR L ANALYSE FREQUENTIELLE",
                    "ANALYSE FREQUENTIELLE",
                    "OUTILS ANALYSE FREQ",
                    "ANALYSE FREQ",
                    "FREQUENTIEL",
                    "FOURIER",
                    "FREQ",
                    "OAF",
                ],
            },
        ]
    ),
    ue(
        {
            id: "ue_1_6_2",
            code: "UE1.6.2",
            label: "Électronique & Nanosciences - Fondamentaux",
            ects: 7,
            semester: 6,
            subjectKey: S.physics,
        },
        [
            {
                id: "s6_projet_elec_num",
                label: "Projet d'électronique numérique",
                weight: 20,
                evals: { CC1: 50, PROJ: 50 },
                keywords: [
                    "PROJET D ELECTRONIQUE NUMERIQUE",
                    "PROJET ELECTRONIQUE NUMERIQUE",
                    "PROJET ELEC NUMERIQUE",
                    "PROJET D ELECTRONIQUE",
                    "PROJET ELECTRONIQUE",
                    "PROJET ELEC NUM",
                    "PROJ ELEC NUM",
                    "PROJ ELECNUM",
                    "PROJET ELEC",
                    "PROJ ELEC",
                    "PROJELEC",
                    "ELECTRONIQUE NUMERIQUE",
                    "ELEC NUM",
                    "ELECNUM",
                ],
            },
            {
                id: "s6_semi_conducteurs",
                label: "Physique des semi-conducteurs 1",
                weight: 40,
                evals: { EI: 40, EF: 60 },
                keywords: [
                    "PHYSIQUE DES SEMI CONDUCTEURS",
                    "PHYSIQUE DES SEMICONDUCTEURS",
                    "SEMI CONDUCTEUR",
                    "SEMICONDUCTEUR",
                    "PHYS SC",
                    "PSC",
                ],
            },
            {
                id: "s6_elec_analogique",
                label: "Électronique analogique",
                weight: 40,
                evals: { EI: 30, EF: 50, TP1: 20 },
                keywords: [
                    "ELECTRONIQUE ANALOGIQUE",
                    "ELEC ANALOGIQUE",
                    "ELEC ANALOG",
                    "ELEC ANA",
                    "ELECANA",
                    "ELECA",
                    "ANALOGIQUE",
                    "ANALOG",
                ],
            },
        ]
    ),
    ue(
        {
            id: "ue_1_6_3",
            code: "UE1.6.3",
            label: "Informatique",
            ects: 6,
            semester: 6,
            subjectKey: S.computerScience,
        },
        [
            {
                id: "s6_projet_info",
                label: "Projet d'informatique",
                weight: 15,
                evals: { SOUT: 100 },
                keywords: [
                    "PROJET D INFORMATIQUE",
                    "PROJET INFORMATIQUE",
                    "PROJET INFO",
                    "PROJ INFO",
                    "PROJINFO",
                ],
            },
            {
                id: "s6_reseaux",
                label: "Réseaux",
                weight: 25,
                evals: { EF: 100 },
                keywords: ["RESEAUX", "RESEAU", "NETWORK"],
            },
            {
                id: "s6_systemes",
                label: "Systèmes",
                weight: 25,
                evals: { EF: 100 },
                keywords: [
                    "SYSTEMES D EXPLOITATION",
                    "SYSTEME D EXPLOITATION",
                    "SYSTEMES",
                    "SYSTEME",
                    "LINUX",
                    "UNIX",
                ],
            },
            {
                id: "s6_devops",
                label: "DevOps",
                weight: 35,
                track: "prepa",
                evals: { EF: 60, TP1: 40 },
                keywords: ["DEVOPS", "DEV OPS"],
            },
            {
                id: "s6_prog_objet",
                label: "Programmation objet",
                weight: 35,
                track: "neo_cpge",
                evals: { EF: 60, TP1: 40 },
                keywords: [
                    "PROGRAMMATION ORIENTEE OBJET",
                    "PROGRAMMATION OBJET",
                    "PROG OBJET",
                    "PROG OBJ",
                    "OBJET",
                    "POO",
                    "JAVA",
                ],
            },
        ]
    ),
    ue(
        {
            id: "ue_1_6_4",
            code: "UE1.6.4",
            label: "Humanités, Langues",
            ects: 4,
            semester: 6,
            subjectKey: S.fhs,
        },
        [
            {
                id: "s6_anglais",
                label: "Anglais",
                weight: 50,
                evals: { CC1: 50, CC2: 30, TP1: 20 },
                keywords: ANGLAIS_KEYWORDS,
                subjectKey: S.english,
            },
            {
                id: "s6_travail_equipe",
                label: "Compétences à travailler en équipe",
                weight: 20,
                evals: { CC1: 50, TP1: 50 },
                keywords: [
                    "COMPETENCES A TRAVAILLER EN EQUIPE",
                    "TRAVAILLER EN EQUIPE",
                    "TRAVAIL EN EQUIPE",
                    "TRAVAIL EQUIPE",
                    "COMP EQUIPE",
                    "EQUIPE",
                ],
            },
            {
                id: "s6_ethique",
                label: "Éthique",
                weight: 20,
                evals: { CC1: 100 },
                keywords: ["ETHIQUE", "ETHIC"],
            },
            {
                id: "s6_decouverte_recherche",
                label: "Découverte des activités recherche",
                ungraded: true,
                keywords: [
                    "DECOUVERTE DES ACTIVITES RECHERCHE",
                    "DECOUVERTE RECHERCHE",
                    "ACTIVITES RECHERCHE",
                    "RECHERCHE",
                ],
            },
            {
                id: "s6_conferences_junia",
                label: "Conférences JUNIA",
                ungraded: true,
                keywords: ["CONFERENCES JUNIA", "CONFERENCE"],
            },
            {
                id: "s6_promotion_junia",
                label: "Promotion JUNIA",
                weight: 10,
                evals: { TP1: 100 },
                keywords: ["PROMOTION JUNIA", "PROMOTION", "PROMO"],
            },
            {
                id: "s6_ppp",
                label: "Projet Personnel et Professionnel",
                ungraded: true,
                keywords: PPP_KEYWORDS,
            },
        ]
    ),
    ue(
        {
            id: "ue_1_6_5",
            code: "UE1.6.5",
            label: "Organisation et Management des Entreprises",
            ects: 4,
            semester: 6,
            subjectKey: S.ome,
        },
        [
            {
                id: "s6_comptabilite",
                label: "Comptabilité",
                weight: 25,
                evals: { EF: 100 },
                keywords: ["COMPTABILITE", "COMPTA"],
            },
            {
                id: "s6_economie_entreprise",
                label: "Économie d'entreprise",
                weight: 25,
                evals: { EF: 100 },
                keywords: [
                    "ECONOMIE D ENTREPRISE",
                    "ECONOMIE ENTREPRISE",
                    "ECO D ENTREPRISE",
                    "ECO ENTREPRISE",
                    "ECO ENT",
                    "ECONOMIE",
                ],
            },
            {
                id: "s6_sante_securite",
                label: "Santé, sécurité au travail",
                weight: 25,
                evals: { EF: 100 },
                keywords: [
                    "SANTE SECURITE AU TRAVAIL",
                    "SANTE SECURITE",
                    "SECURITE AU TRAVAIL",
                    "SANTE",
                    "SST",
                ],
            },
            {
                id: "s6_marketing",
                label: "Marketing",
                weight: 25,
                evals: { EF: 100 },
                keywords: ["MARKETING", "MKT"],
            },
        ]
    ),
    ue(
        {
            id: "ue_1_6_6",
            code: "UE1.6.6",
            label: "Projet",
            ects: 5,
            semester: 6,
            subjectKey: S.projet,
        },
        [
            {
                id: "s6_gestion_projet",
                label: "Gestion de projet",
                weight: 15,
                evals: { EF: 60, CC1: 40 },
                keywords: [
                    "GESTION DE PROJET",
                    "GESTION PROJET",
                    "MANAGEMENT DE PROJET",
                    "GEST PROJ",
                    "GESTPROJ",
                ],
            },
            {
                id: "s6_projet_fin_annee",
                label: "Projet de fin d'année",
                weight: 85,
                evals: { PROJ: 100 },
                keywords: [
                    "PROJET DE FIN D ANNEE",
                    "PROJET FIN D ANNEE",
                    "PROJET FIN ANNEE",
                    "PROJET DE FIN",
                    "PROJET FIN",
                    "PROJ FIN",
                    "PFA",
                ],
            },
        ]
    ),
];

export const ISEN3_UES: Isen3Ue[] = [...S5_UES, ...S6_UES];

/**
 * UEs d'un semestre pour une filière : masque les modules de l'autre
 * filière (Langage interprété / DevOps pour la prépa intégrée ISEN,
 * Programmation procédurale / objet pour Néo + CPGE), les modules
 * « Néo » de la remédiation pour la prépa, et l'UE de remédiation
 * elle-même si `includeRemediation` est faux.
 */
export function getIsen3Ues(
    semester: Isen3Semester,
    track: Isen3Track,
    includeRemediation = false
): Isen3Ue[] {
    return ISEN3_UES.filter(
        (u) => u.semester === semester && (includeRemediation || !u.remediation)
    )
        .map((u) => ({
            ...u,
            modules: u.modules.filter((m) => isModuleInTrack(m, track)),
        }))
        .filter((u) => u.modules.length > 0);
}

export function isModuleInTrack(
    module: Isen3Module,
    track: Isen3Track
): boolean {
    if (!module.track) return true;
    if (module.track === "neo_only") return track === "neo_cpge";
    return module.track === track;
}

// ---------------------------------------------------------------------------
// Rapprochement texte → module
// ---------------------------------------------------------------------------

/** Sans accents, majuscules, ponctuation → espace, entouré d'espaces. */
export function normalizeIsen3Text(text: string): string {
    const core = (text ?? "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, " ")
        .trim();
    return ` ${core} `;
}

/** Vrai si le code Aurion porte un marqueur de classe ISEN3. */
export function isIsen3Code(code: string): boolean {
    const upper = (code ?? "").toUpperCase();
    return ISEN3_CLASS_MARKERS.some((m) => upper.includes(m));
}

/** Semestre ISEN3 encodé dans le code (`_S5_` / `_S6_`), sinon null. */
export function getIsen3SemesterFromCode(code: string): Isen3Semester | null {
    const m = (code ?? "").toUpperCase().match(/_S([1-9][0-9]?)(?:_|$)/);
    if (!m) return null;
    if (m[1] === "5") return 5;
    if (m[1] === "6") return 6;
    return null;
}

/** Position du mot-clé normalisé dans le texte normalisé, sinon -1
 * (le mot-clé doit commencer à une frontière de mot). */
function keywordIndex(normalizedText: string, keyword: string): number {
    const kw = normalizeIsen3Text(keyword).trimEnd();
    if (kw.trim() === "") return -1;
    return normalizedText.indexOf(kw);
}

export type Isen3ModuleMatch = {
    ue: Isen3Ue;
    module: Isen3Module;
    /** Longueur du mot-clé gagnant (spécificité). */
    score: number;
    /** Mots-clés normalisés du module trouvés dans le texte. */
    matchedKeywords: string[];
};

/**
 * Module ISEN3 le plus spécifique dont un mot-clé apparaît dans `text`
 * (code et/ou libellé Aurion). Toutes filières et la remédiation sont
 * prises en compte ; restreint au semestre donné s'il est fourni.
 */
export function findIsen3Module(
    text: string,
    semester?: Isen3Semester | null
): Isen3ModuleMatch | null {
    const normalized = normalizeIsen3Text(text);
    let best: Isen3ModuleMatch | null = null;
    for (const u of ISEN3_UES) {
        if (semester && u.semester !== semester) continue;
        for (const m of u.modules) {
            const matchedKeywords: string[] = [];
            let score = 0;
            for (const kw of m.codeKeywords) {
                if (keywordIndex(normalized, kw) === -1) continue;
                const n = normalizeIsen3Text(kw).trim();
                matchedKeywords.push(n);
                score = Math.max(score, n.length);
            }
            if (score === 0) continue;
            if (
                best === null ||
                score > best.score ||
                (score === best.score &&
                    matchedKeywords.length > best.matchedKeywords.length)
            ) {
                best = { ue: u, module: m, score, matchedKeywords };
            }
        }
    }
    return best;
}

export function getIsen3UeById(ueId: string): Isen3Ue | undefined {
    return ISEN3_UES.find((u) => u.id === ueId);
}
