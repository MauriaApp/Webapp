import { useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
    ArrowLeft,
    DoorOpen,
    GraduationCap,
    Loader2,
    Search,
    Users,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type FullCalendar from "@fullcalendar/react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { PlanningCalendar } from "@/components/planning-calendar";
import { DrawerPlanningContent } from "@/components/drawer-planning-content";
import { AurionDownState } from "@/components/aurion-down-state";
import { useJuniaStatus } from "@/lib/hooks/use-junia-status";
import { fadeIn, staggerGroup } from "@/lib/motion";
import { parseFromTitle } from "@/lib/utils/home";
import {
    fetchEntityPlanning,
    fetchSearchIndexStatus,
    searchPeople,
    searchSchedule,
} from "@/lib/api/schedule-search";
import {
    SearchEntity,
    SearchStudent,
    SearchTeacher,
} from "@/types/schedule-search";
import { Lesson } from "@/types/aurion";
import { PreparedLesson } from "@/types/home";
import {
    getClassCollesLessons,
    getRoomCollesLessons,
    getStudentCollesLessons,
    getTeacherCollesLessons,
} from "@/lib/utils/colles";

const kindIcons = {
    room: DoorOpen,
    group: Users,
    teacher: GraduationCap,
} as const;

/**
 * Search over the weekly schedule index: rooms, classes and — for admins only
 * — teachers and students. `query` is already debounced by the caller. Picking
 * a result opens that entity's schedule right here, inside the screen, instead
 * of navigating away.
 */
export function ScheduleSearch({ query }: { query: string }) {
    const { t } = useTranslation();
    const aurionDown = useJuniaStatus()?.aurionDown ?? false;

    const [selected, setSelected] = useState<SearchEntity | null>(null);
    // Clicking an event opens the same read-only detail drawer as the
    // personal planning — pure client-side parsing of the title.
    const [eventInfo, setEventInfo] = useState<PreparedLesson | null>(null);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const calendarRef = useRef<FullCalendar>(null);

    const { data: search, isFetching: searching } = useQuery({
        queryKey: ["scheduleSearch", "search", query],
        queryFn: () => searchSchedule(query),
        enabled: query.length > 0,
        staleTime: 1000 * 60 * 5,
    });

    // Teachers and students ride along the normal search. The API answers 404
    // for anyone but admins, so this stays null for them — no extra UI, no
    // hint the feature exists.
    const { data: people } = useQuery({
        queryKey: ["scheduleSearch", "people", query],
        queryFn: () => searchPeople(query),
        enabled: query.length > 0,
        staleTime: 1000 * 60 * 5,
    });

    // The index is rebuilt once a week by whoever searches first. While that
    // runs, poll so the progress bar advances; stop as soon as it is ready.
    const { data: polledStatus } = useQuery({
        queryKey: ["scheduleSearch", "status"],
        queryFn: fetchSearchIndexStatus,
        refetchInterval: (q) =>
            q.state.data?.state === "building" ? 2000 : false,
        staleTime: 0,
    });

    const status = polledStatus ?? search?.status ?? null;
    const building = status?.state === "building";
    // A stale index keeps being served while the new one is built, so only a
    // completely empty one is worth blocking the results list for.
    const indexEmpty = status?.state === "empty";

    const { data: lessons = [], isFetching: loadingPlanning } = useQuery<
        Lesson[]
    >({
        queryKey: ["scheduleSearch", "planning", selected?.kind, selected?.id],
        queryFn: async () => {
            if (!selected) return [];
            return (await fetchEntityPlanning(selected.kind, selected.id)) ?? [];
        },
        enabled: Boolean(selected),
        staleTime: 1000 * 60 * 5,
    });

    // Khôlles are not in Aurion, so they are not in the index either: the
    // public colles sheet is folded in client-side, the same way the personal
    // planning does it. A room gets every khôlle it hosts, a class every
    // khôlle of its groups, a student their own (resolved server-side off the
    // private roster), a teacher every khôlle they give.
    const colles = useMemo(() => {
        if (!selected) return [];
        switch (selected.kind) {
            case "room":
                return getRoomCollesLessons(selected.id);
            case "teacher":
                return getTeacherCollesLessons(selected.id);
            case "group":
                return selected.collesGroup
                    ? getStudentCollesLessons(
                          selected.label,
                          selected.collesGroup
                      )
                    : getClassCollesLessons(selected.label);
        }
    }, [selected]);
    const planningLessons = useMemo(
        () => [...lessons, ...colles],
        [lessons, colles]
    );

    const results = search?.results ?? [];
    const teachers: SearchTeacher[] = people?.teachers ?? [];
    const students: SearchStudent[] = people?.students ?? [];
    const hasPeople = teachers.length + students.length > 0;
    const progress =
        status && status.total > 0
            ? Math.round((status.done / status.total) * 100)
            : 0;

    if (selected) {
        return (
            <motion.div
                variants={staggerGroup}
                initial="hidden"
                animate="show"
                className="space-y-4"
            >
                <motion.div variants={fadeIn} className="space-y-2">
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setSelected(null)}
                    >
                        <ArrowLeft className="h-4 w-4" />
                        {t("schedulePage.freeRooms.search.back")}
                    </Button>
                    <div>
                        <h2 className="text-lg font-semibold leading-tight">
                            {selected.label}
                        </h2>
                        {selected.detail && (
                            <p className="text-sm text-muted-foreground">
                                {selected.detail}
                            </p>
                        )}
                    </div>
                </motion.div>

                {loadingPlanning ? (
                    <motion.div
                        variants={fadeIn}
                        className="flex flex-col items-center gap-2 py-16 text-muted-foreground"
                    >
                        <Loader2 className="h-6 w-6 animate-spin" />
                        <p className="text-sm">
                            {t("schedulePage.freeRooms.search.loading")}
                        </p>
                    </motion.div>
                ) : planningLessons.length === 0 ? (
                    <motion.p
                        variants={fadeIn}
                        className="py-16 text-center text-sm text-muted-foreground"
                    >
                        {t("schedulePage.freeRooms.search.noLessons")}
                    </motion.p>
                ) : (
                    <motion.section
                        variants={fadeIn}
                        className="rounded-lg overflow-hidden shadow-lg"
                    >
                        <PlanningCalendar
                            ref={calendarRef}
                            eventSources={[planningLessons]}
                            studentEmail={null}
                            onEventClick={(info) => {
                                const event = info.event.toJSON();
                                const {
                                    courseTitle,
                                    location,
                                    type,
                                    teacher,
                                    notes,
                                } = parseFromTitle(event as Lesson, {
                                    studentEmail: null,
                                });
                                setEventInfo({
                                    courseTitle,
                                    location,
                                    type,
                                    teacher,
                                    ...(notes ? { notes } : {}),
                                    details: event,
                                } as unknown as PreparedLesson);
                                setDrawerOpen(true);
                            }}
                        />
                    </motion.section>
                )}

                <DrawerPlanningContent
                    drawerOpen={drawerOpen}
                    setDrawerOpen={setDrawerOpen}
                    eventInfo={eventInfo}
                />
            </motion.div>
        );
    }

    return (
        <motion.div
            variants={staggerGroup}
            initial="hidden"
            animate="show"
            className="space-y-4"
        >
            {building && (
                <motion.div variants={fadeIn}>
                    <Card>
                        <CardContent className="space-y-2 py-4">
                            <p className="text-sm font-medium">
                                {t("schedulePage.freeRooms.search.indexing.title")}
                            </p>
                            <p className="text-xs text-muted-foreground">
                                {status?.phase === "plannings"
                                    ? t(
                                          "schedulePage.freeRooms.search.indexing.plannings"
                                      )
                                    : t(
                                          "schedulePage.freeRooms.search.indexing.events",
                                          {
                                              done: status?.done ?? 0,
                                              total: status?.total ?? 0,
                                          }
                                      )}
                            </p>
                            <Progress value={progress} />
                        </CardContent>
                    </Card>
                </motion.div>
            )}

            <AnimatePresence mode="popLayout">
                {searching && results.length === 0 && !hasPeople ? (
                    <motion.div
                        key="searching"
                        variants={fadeIn}
                        className="flex justify-center py-12"
                    >
                        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                    </motion.div>
                ) : results.length === 0 && !hasPeople ? (
                    <motion.div key="empty" variants={fadeIn}>
                        <div className="text-center py-12">
                            <div className="bg-mauria-card rounded-xl shadow-md p-8 max-w-md mx-auto">
                                {aurionDown && indexEmpty ? (
                                    <AurionDownState
                                        message={t(
                                            "schedulePage.freeRooms.search.aurionDownMessage"
                                        )}
                                    />
                                ) : (
                                    <p className="text-sm text-muted-foreground">
                                        {indexEmpty
                                            ? t(
                                                  "schedulePage.freeRooms.search.indexing.wait"
                                              )
                                            : t(
                                                  "schedulePage.freeRooms.search.noResults"
                                              )}
                                    </p>
                                )}
                            </div>
                        </div>
                    </motion.div>
                ) : (
                    <motion.ul
                        key="results"
                        variants={staggerGroup}
                        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
                    >
                        {results.map((entity) => {
                            // Unknown kinds can still sit in the persisted
                            // React Query cache: fall back to the search glyph
                            // rather than crash.
                            const Icon = kindIcons[entity.kind] ?? Search;
                            return (
                                <motion.li
                                    key={`${entity.kind}-${entity.id}`}
                                    variants={fadeIn}
                                >
                                    <button
                                        type="button"
                                        onClick={() => setSelected(entity)}
                                        className="h-full w-full text-left"
                                    >
                                        <Card className="flex h-full items-center gap-3 border-none bg-white p-4 shadow-md transition-transform duration-150 hover:-translate-y-0.5 dark:bg-mauria-card">
                                            <Icon className="h-5 w-5 shrink-0 text-mauria-purple dark:text-mauria-accent" />
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate text-sm font-semibold text-foreground">
                                                    {entity.label}
                                                </p>
                                                {entity.detail && (
                                                    <p className="truncate text-xs text-muted-foreground">
                                                        {entity.detail}
                                                    </p>
                                                )}
                                            </div>
                                            {entity.type === "Promotion" && (
                                                <Badge variant="secondary">
                                                    {t(
                                                        "schedulePage.freeRooms.search.promotion"
                                                    )}
                                                </Badge>
                                            )}
                                        </Card>
                                    </button>
                                </motion.li>
                            );
                        })}
                        {students.map((student) => (
                            <motion.li
                                key={`student-${student.groupId}-${student.lastName}`}
                                variants={fadeIn}
                            >
                                <button
                                    type="button"
                                    onClick={() =>
                                        setSelected({
                                            kind: "group",
                                            id: student.groupId,
                                            label: student.className,
                                            detail: "",
                                            type: "Promotion",
                                            count: 0,
                                            collesGroup: student.collesGroup,
                                        })
                                    }
                                    className="h-full w-full text-left"
                                >
                                    <Card className="flex h-full items-center gap-3 border-none bg-white p-4 shadow-md transition-transform duration-150 hover:-translate-y-0.5 dark:bg-mauria-card">
                                        <Users className="h-5 w-5 shrink-0 text-mauria-purple dark:text-mauria-accent" />
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-sm font-semibold text-foreground">
                                                {student.firstName}{" "}
                                                {student.lastName}
                                            </p>
                                            <p className="truncate text-xs text-muted-foreground">
                                                {student.className}
                                            </p>
                                        </div>
                                        <Badge variant="secondary">
                                            {t(
                                                "schedulePage.freeRooms.search.student"
                                            )}
                                        </Badge>
                                    </Card>
                                </button>
                            </motion.li>
                        ))}
                        {teachers.map((teacher) => (
                            <motion.li
                                key={`teacher-${teacher.name}`}
                                variants={fadeIn}
                            >
                                <button
                                    type="button"
                                    onClick={() =>
                                        setSelected({
                                            kind: "teacher",
                                            id: teacher.name,
                                            label: teacher.name,
                                            detail: "",
                                            type: "",
                                            count: teacher.lessons,
                                        })
                                    }
                                    className="h-full w-full text-left"
                                >
                                    <Card className="flex h-full items-center gap-3 border-none bg-white p-4 shadow-md transition-transform duration-150 hover:-translate-y-0.5 dark:bg-mauria-card">
                                        <GraduationCap className="h-5 w-5 shrink-0 text-mauria-purple dark:text-mauria-accent" />
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-sm font-semibold text-foreground">
                                                {teacher.name}
                                            </p>
                                        </div>
                                    </Card>
                                </button>
                            </motion.li>
                        ))}
                    </motion.ul>
                )}
            </AnimatePresence>
        </motion.div>
    );
}
