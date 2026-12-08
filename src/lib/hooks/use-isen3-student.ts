import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchGrades } from "@/lib/api/aurion";
import { isIsen3Code, normalizeIsen3Text } from "@/lib/data/isen3-curriculum";
import { detectStudentClass, isIsen3Class } from "@/lib/utils/grades";
import { useAurionWarm } from "@/lib/hooks/use-aurion-warm";
import { usePlanning } from "@/lib/hooks/use-planning";
import { Grade } from "@/types/aurion";

const ISEN3_PLANNING_HINTS = [
    "MECANIQUE QUANTIQUE",
    "DECRYPTAGE DE L INFORMATION",
    "ENJEU DES TRANSITIONS",
    "ENJEUX DES TRANSITIONS",
    "PHYSIQUE DES SEMI CONDUCTEURS",
    "PHYSIQUE DES SEMICONDUCTEURS",
    "OUTILS POUR L ANALYSE FREQUENTIELLE",
];

function isIsen3PlanningTitle(title: string): boolean {
    if (isIsen3Code(title)) return true;
    const norm = normalizeIsen3Text(title);
    return ISEN3_PLANNING_HINTS.some((hint) => norm.includes(` ${hint} `));
}

/**
 * Flag de debug : quand il vaut `true`, la section ISEN3 / CIR3 / CSI3 est
 * accessible à tous les étudiants, quelle que soit leur classe.
 */
const ISEN3_ACCESS_OVERRIDE = true;

/**
 * Vrai uniquement pour les étudiants ISEN3 / CIR3 / CSI3 : la classe est
 * détectée depuis les codes de notes Aurion (cache ["grades"], partagé avec
 * la page notes), ou, à défaut de note publiée, depuis les titres du
 * planning (cache ["planning"]). Faux pour toutes les autres classes
 * (HEI3/4/5, CPG1/2, CIR1/2, CSI1/2…).
 */
export function useIsIsen3Student(): boolean {
    const { isWarming } = useAurionWarm();

    const { data: grades = [] } = useQuery<Grade[]>({
        queryKey: ["grades"],
        queryFn: async () => {
            const res = await fetchGrades();
            if (!res?.success) throw new Error("Failed to fetch grades");
            return res.data ?? [];
        },
        enabled: !isWarming,
        staleTime: 1000 * 60 * 5,
        gcTime: 1000 * 60 * 60 * 24,
    });

    const lessons = usePlanning();

    const isIsen3 = useMemo(
        () =>
            isIsen3Class(detectStudentClass(grades)) ||
            lessons.some((lesson) => isIsen3PlanningTitle(lesson.title ?? "")),
        [grades, lessons]
    );

    return ISEN3_ACCESS_OVERRIDE || isIsen3;
}
