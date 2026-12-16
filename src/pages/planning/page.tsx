import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import FullCalendar from "@fullcalendar/react";
import FrLocale from "@fullcalendar/core/locales/fr";
import EsLocale from "@fullcalendar/core/locales/es";
import { ArrowLeft, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { toast } from "sonner";
import { fetchPlanning } from "@/lib/api/aurion";
import { useQuery } from "@tanstack/react-query";
import { fadeIn, staggerGroup } from "@/lib/motion";
import "./planning.css";

import { PullToRefresh } from "@/components/pull-to-refresh";
import { PlanningCalendar } from "@/components/planning-calendar";
import { Lesson } from "@/types/aurion";
import { parseFromTitle } from "@/lib/utils/home";
import {
    DrawerUserEvent,
    UserEventSlot,
} from "@/components/drawer-user-event";
import {
    getUserEventsFromLocalStorage,
    removeUserEventFromLocalStorage,
    saveUserEventToLocalStorage,
} from "@/lib/utils/planning";
import { UserEvent } from "@/types/data";
import { PreparedLesson } from "@/types/home";
import { DrawerPlanningContent } from "@/components/drawer-planning-content";
import { DrawerExportPlanning } from "@/components/drawer-export-planning";
import { FreeRoomsView } from "./free-rooms-view";
import { format } from "date-fns";
import { getDateLocale } from "@/lib/utils/translations";
import { Button } from "@/components/ui/button";
import { useTranslation } from "react-i18next";
import { useAurionWarm } from "@/lib/hooks/use-aurion-warm";
import { useColles, useResolvedPlanning } from "@/lib/hooks/use-colles";
import { applyExtraTime, useExtraTimeEnabled } from "@/lib/utils/extra-time";
import { useLocation, useNavigate } from "react-router";
import { cn } from "@/lib/utils/cn";

export function PlanningPage() {
    const calendarRef = useRef<FullCalendar>(null);
    const { t, i18n } = useTranslation();
    // Which FullCalendar view is on screen. The calendar only changes view
    // through the header buttons rendered below, so mirroring the click is
    // enough to keep the active pill right.
    const [fcView, setFcView] = useState<"timeGridWeek" | "timeGridDay">(
        "timeGridWeek"
    );
    // Mirrors the phone's toolbar: FullCalendar disables its own "today"
    // button once the visible range already contains today, and planning.css
    // hides the disabled one. Starts hidden — an unfocused week view holds
    // today — and `onDatesChange` corrects it as soon as the calendar mounts.
    const [todayOnScreen, setTodayOnScreen] = useState(true);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [eventInfo, setEventInfo] = useState<PreparedLesson | null>(null);
    const [userEvents, setUserEvents] = useState<UserEvent[]>(
        getUserEventsFromLocalStorage
    );
    const [formOpen, setFormOpen] = useState(false);
    const [editedEvent, setEditedEvent] = useState<UserEvent | null>(null);
    const [formSlot, setFormSlot] = useState<UserEventSlot | null>(null);
    const [exportDrawerOpen, setExportDrawerOpen] = useState(false);
    const editTimeoutRef = useRef<number | null>(null);
    const location = useLocation();
    const navigate = useNavigate();

    useEffect(
        () => () => {
            if (editTimeoutRef.current !== null) {
                window.clearTimeout(editTimeoutRef.current);
            }
        },
        []
    );
    // The home page's "Chercher une salle libre" button lands here through the
    // router state: the page opens on the free rooms, and its back button then
    // returns home instead of dropping to the calendar.
    const fromHome = location.state?.view === "freeRooms";
    const [view, setView] = useState<"calendar" | "freeRooms">(
        fromHome ? "freeRooms" : "calendar"
    );
    const { isWarming } = useAurionWarm();

    const colles = useColles();

    useEffect(() => {
        const handler = (lng: string) => {
            const fcLocale =
                lng === "fr" ? FrLocale : lng === "es" ? EsLocale : undefined;
            calendarRef.current?.getApi().setOption("locale", fcLocale);
        };
        i18n.on("languageChanged", handler);
        return () => {
            i18n.off("languageChanged", handler);
        };
    }, [i18n]);

    const {
        data: lessons = [],
        refetch,
        isLoading,
        isFetching,
        dataUpdatedAt,
    } = useQuery<Lesson[], Error>({
        queryKey: ["planning"],
        queryFn: async (): Promise<Lesson[]> => {
            const res = await fetchPlanning();
            // Throw (don't return []) on failure so React Query keeps the
            // cached data instead of wiping it — e.g. a failed
            // refetch-on-focus after the app was backgrounded.
            if (!res?.success) {
                throw new Error("Failed to fetch planning");
            }
            return res.data ?? [];
        },
        enabled: !isWarming,
        staleTime: 1000 * 60 * 5, // 5 min frais
        gcTime: 1000 * 60 * 60 * 24, // 24h cache
        refetchOnWindowFocus: true, // refresh background si focus fenêtre
        placeholderData: (previousData) => previousData,
    });

    const resolvedLessons = useResolvedPlanning(lessons);
    const extraTimeEnabled = useExtraTimeEnabled();

    // "Tiers temps": only the calendar shows the stretched DS, the raw
    // planning stays what Aurion (and the export) says.
    const shownLessons = useMemo(
        () => applyExtraTime(resolvedLessons, extraTimeEnabled),
        [resolvedLessons, extraTimeEnabled]
    );

    const isBusy = isWarming || isLoading || isFetching;

    const handleRefresh = () => {
        void refetch();
    };

    const refreshUserEvents = useCallback(() => {
        setUserEvents(getUserEventsFromLocalStorage());
    }, []);

    const openEventForm = (slot: UserEventSlot | null) => {
        setEditedEvent(null);
        setFormSlot(slot);
        setFormOpen(true);
    };

    // Read from the shown event rather than looked up, so the actions stay
    // put while the drawer closes on an event that was just deleted.
    const isUserEventShown = eventInfo?.details.className === "est-perso";
    const selectedUserEvent = eventInfo
        ? userEvents.find((ue) => ue.id === eventInfo.details.id)
        : undefined;

    const handleEditUserEvent = () => {
        if (!selectedUserEvent) return;
        setEditedEvent(selectedUserEvent);
        setFormSlot(null);
        setDrawerOpen(false);
        // Editing swaps the detail drawer for the form: the form only opens
        // once the detail drawer is done closing, two drawers can't overlap.
        // Timed on vaul's own transition, its onAnimationEnd only fires for
        // drags and outside clicks, never for a close driven by `open`.
        editTimeoutRef.current = window.setTimeout(() => {
            editTimeoutRef.current = null;
            setFormOpen(true);
        }, 500);
    };

    const handleDeleteUserEvent = () => {
        if (!selectedUserEvent) return;
        const deleted = selectedUserEvent;
        removeUserEventFromLocalStorage({ userEventId: deleted.id });
        refreshUserEvents();
        setDrawerOpen(false);
        toast.success(t("schedulePage.userEvents.deleted"), {
            duration: 5000,
            action: {
                label: t("schedulePage.userEvents.undo"),
                onClick: () => {
                    saveUserEventToLocalStorage({ userEvent: deleted });
                    refreshUserEvents();
                },
            },
        });
    };

    const handleExport = () => {
        setExportDrawerOpen(true);
    };

    const handleCalendarViewChange = (next: "timeGridWeek" | "timeGridDay") => {
        calendarRef.current?.getApi().changeView(next);
        setFcView(next);
    };

    return (
        <PullToRefresh
            onRefresh={handleRefresh}
            isPullable={view === "calendar" && !isBusy}
            pullingText={t("common.pullToRefresh")}
            refreshingText={t("common.refreshing")}
        >
            <motion.div variants={staggerGroup} initial="hidden" animate="show">
                <motion.div
                    variants={fadeIn}
                    className="flex items-center justify-between gap-2 mt-4 mb-6 lg:grid lg:grid-cols-[1fr_auto_1fr]"
                >
                    <h2 className="text-3xl font-bold text-mauria-purple dark:text-white lg:justify-self-start">
                        {t(
                            view === "calendar"
                                ? "schedulePage.title"
                                : "schedulePage.freeRooms.title"
                        )}
                    </h2>

                    {/* PC: FullCalendar's own toolbar is hidden at that width
                        (planning.css), and its three chunks are rendered here
                        instead, centred in the space the header had free
                        between the title and the action button. The middle
                        cell of the grid keeps "Semaine/Jour" on the page's
                        centre line whatever the title's length. */}
                    <div className="hidden items-center gap-8 lg:flex">
                        {view === "calendar" && (
                            <>
                                <button
                                    type="button"
                                    // `invisible` rather than unmounted: the
                                    // box stays in the row, so Semaine/Jour
                                    // doesn't drift off the centre line.
                                    className={cn(
                                        "planning-toolbar-button cursor-pointer",
                                        todayOnScreen && "invisible"
                                    )}
                                    onClick={() =>
                                        calendarRef.current?.getApi().today()
                                    }
                                >
                                    {t("schedulePage.buttons.today")}
                                </button>
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        className="planning-toolbar-button cursor-pointer"
                                        data-active={fcView === "timeGridWeek"}
                                        onClick={() =>
                                            handleCalendarViewChange(
                                                "timeGridWeek"
                                            )
                                        }
                                    >
                                        {t("schedulePage.buttons.week")}
                                    </button>
                                    <button
                                        type="button"
                                        className="planning-toolbar-button cursor-pointer"
                                        data-active={fcView === "timeGridDay"}
                                        onClick={() =>
                                            handleCalendarViewChange(
                                                "timeGridDay"
                                            )
                                        }
                                    >
                                        {t("schedulePage.buttons.day")}
                                    </button>
                                </div>
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        aria-label={t("common.previous")}
                                        className="planning-toolbar-button cursor-pointer"
                                        onClick={() =>
                                            calendarRef.current?.getApi().prev()
                                        }
                                    >
                                        <ChevronLeft className="h-[1.5em] w-[1.5em]" />
                                    </button>
                                    <button
                                        type="button"
                                        aria-label={t("common.next")}
                                        className="planning-toolbar-button cursor-pointer"
                                        onClick={() =>
                                            calendarRef.current?.getApi().next()
                                        }
                                    >
                                        <ChevronRight className="h-[1.5em] w-[1.5em]" />
                                    </button>
                                </div>
                            </>
                        )}
                    </div>

                    {view === "calendar" ? (
                        <div className="flex items-center gap-2 lg:justify-self-end">
                            {/* Moved up here on PC, where the header had room;
                                phones keep the one under the calendar. */}
                            <Button
                                size="sm"
                                variant="outline"
                                className="hidden lg:inline-flex"
                                onClick={handleExport}
                            >
                                {t("schedulePage.exportDrawer.openButton")}
                            </Button>
                            <Button
                                size="sm"
                                className="w-9 px-0"
                                onClick={() => openEventForm(null)}
                                aria-label={t(
                                    "schedulePage.userEvents.addTitle"
                                )}
                            >
                                <Plus className="h-5 w-5" />
                            </Button>
                        </div>
                    ) : (
                        <Button
                            variant="outline"
                            size="sm"
                            className="lg:justify-self-end"
                            onClick={() =>
                                fromHome ? navigate("/") : setView("calendar")
                            }
                        >
                            <ArrowLeft className="h-4 w-4" />
                            {t(
                                fromHome
                                    ? "common.back"
                                    : "schedulePage.freeRooms.back"
                            )}
                        </Button>
                    )}
                </motion.div>

                {view === "calendar" ? (
                    <motion.section
                        variants={fadeIn}
                        // No shadow on PC: the block is full width there, and
                        // a shadow around that much area reads as a stray grey
                        // band rather than depth. Phones keep it.
                        className="rounded-lg overflow-hidden shadow-lg lg:shadow-none"
                    >
                        <PlanningCalendar
                            ref={calendarRef}
                            onDatesChange={(start, end) => {
                                const now = new Date();
                                setTodayOnScreen(now >= start && now < end);
                            }}
                            eventSources={[shownLessons, userEvents, colles]}
                            onSelect={(info) => {
                                info.view.calendar.unselect();
                                // A long press picks a single 30 min slot:
                                // an hour is the likelier intent.
                                const end =
                                    info.end.getTime() - info.start.getTime() <=
                                    30 * 60 * 1000
                                        ? new Date(
                                              info.start.getTime() +
                                                  60 * 60 * 1000
                                          )
                                        : info.end;
                                openEventForm({ start: info.start, end });
                            }}
                            onEventClick={(info) => {
                                const userEvent = userEvents.find(
                                    (ue) => ue.id === info.event.id
                                );
                                if (userEvent) {
                                    setEventInfo({
                                        courseTitle: userEvent.title,
                                        location: userEvent.location ?? "",
                                        type: t(
                                            "schedulePage.userEvents.type"
                                        ),
                                        teacher: "",
                                        notes: userEvent.notes,
                                        time: "",
                                        details: userEvent,
                                    });
                                    setDrawerOpen(true);
                                    return;
                                }

                                const event = info.event.toJSON();

                                const {
                                    courseTitle,
                                    location,
                                    type,
                                    teacher,
                                    notes,
                                } = parseFromTitle(event as Lesson);
                                const mixedEvent = {
                                    courseTitle,
                                    location,
                                    type,
                                    teacher,
                                    ...(notes ? { notes } : {}),
                                    details: event,
                                } as unknown as PreparedLesson;

                                setEventInfo(mixedEvent);
                                setDrawerOpen(true);
                            }}
                        />
                        <div className="text-sm font-semibold mt-2 ml-2 text-mauria-purple dark:text-gray-300">
                            {t("schedulePage.lastUpdate")}{" "}
                            {format(
                                new Date(dataUpdatedAt),
                                "EEEE d MMM HH'h'mm",
                                {
                                    locale: getDateLocale(i18n.language),
                                }
                            )}
                        </div>
                        <Button
                            className="mt-2 lg:hidden"
                            onClick={handleExport}
                        >
                            {t("schedulePage.exportDrawer.openButton")}
                        </Button>
                    </motion.section>
                ) : (
                    <FreeRoomsView />
                )}
            </motion.div>
            <DrawerPlanningContent
                drawerOpen={drawerOpen}
                setDrawerOpen={setDrawerOpen}
                eventInfo={eventInfo}
                onEdit={isUserEventShown ? handleEditUserEvent : undefined}
                onDelete={isUserEventShown ? handleDeleteUserEvent : undefined}
            />
            <DrawerUserEvent
                open={formOpen}
                onOpenChange={setFormOpen}
                userEvent={editedEvent}
                slot={formSlot}
                onSaved={refreshUserEvents}
            />
            <DrawerExportPlanning
                open={exportDrawerOpen}
                onOpenChange={setExportDrawerOpen}
                lessons={lessons}
                busy={isBusy}
            />
        </PullToRefresh>
    );
}
