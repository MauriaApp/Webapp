import { getDateLocale } from "@/lib/utils/translations";
import {
    Drawer,
    DrawerContent,
    DrawerFooter,
    DrawerHeader,
    DrawerTitle,
} from "./ui/drawer";
import { Separator } from "@/components/ui/separator";
import { format } from "date-fns";
import { PreparedLesson } from "@/types/home";
import {
    BookOpen,
    MapPin,
    Tag,
    User,
    Clock,
    Timer,
    Info,
    ChevronDownIcon,
    CalendarDays,
    NotebookText,
    Pencil,
    Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatLessonTeacher, formatLessonType } from "@/lib/utils/home";
import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";
import { EventExtraInfo } from "@/components/event-extra-info";
import { hasEventDetails } from "@/lib/api/aurion";
import { aurionEventRef } from "@/lib/utils/extra-time";
import { isAurionEvent } from "@/lib/utils/planning";
import { useTechnicalDetailsEnabled } from "@/lib/utils/technical-details";

export function DrawerPlanningContent({
    drawerOpen,
    setDrawerOpen,
    eventInfo,
    onEdit,
    onDelete,
}: {
    drawerOpen: boolean;
    setDrawerOpen: (open: boolean) => void;
    eventInfo: PreparedLesson | null;
    /** Only personal events can be edited or deleted. */
    onEdit?: () => void;
    onDelete?: () => void;
}) {
    const { t, i18n } = useTranslation();
    const locale = getDateLocale(i18n.language);
    const [requested, setRequested] = useState(false);
    const technicalDetailsEnabled = useTechnicalDetailsEnabled();

    // Each event opens collapsed: the request is only made on demand.
    const eventId = eventInfo?.details.id;
    useEffect(() => setRequested(false), [eventId]);

    const showExtra =
        !!eventInfo &&
        (requested || hasEventDetails(aurionEventRef(eventInfo.details)));
    return (
        <Drawer open={drawerOpen} onOpenChange={setDrawerOpen}>
            <DrawerContent
                aria-describedby={undefined}
                className="mx-auto w-full max-w-[960px] bg-card max-h-[85dvh]"
            >
                {eventInfo && (
                    <>
                        <DrawerHeader className="shrink-0 px-6 pt-6 pb-3 text-left">
                            <DrawerTitle className="flex items-center gap-2 text-xl font-semibold">
                                <BookOpen className="h-5 w-5 shrink-0" />
                                {eventInfo.courseTitle}
                            </DrawerTitle>
                        </DrawerHeader>

                        <div className="flex-1 min-h-0 space-y-4 overflow-y-auto overscroll-contain touch-pan-y px-6 pb-6">
                            <div className="space-y-2">
                                {eventInfo.location && (
                                    <div className="flex items-center gap-3">
                                        <MapPin className="w-5 h-5 shrink-0 text-mauria-purple dark:text-muted-foreground" />
                                        <div>
                                            <span className="font-semibold text-muted-foreground text-sm">
                                                {t("drawerPlanningContent.place")}
                                            </span>
                                            <p className="text-foreground">
                                                {eventInfo.location}
                                            </p>
                                        </div>
                                    </div>
                                )}
                                {eventInfo.type && (
                                    <div className="flex items-center gap-3">
                                        <Tag className="w-5 h-5 shrink-0 text-mauria-purple dark:text-muted-foreground" />
                                        <div>
                                            <span className="font-semibold text-muted-foreground text-sm">
                                                {t("drawerPlanningContent.type")}
                                            </span>
                                            <p className="text-foreground">
                                                {formatLessonType(eventInfo.type)}
                                            </p>
                                        </div>
                                    </div>
                                )}
                                {eventInfo.teacher && (
                                    <div className="flex items-center gap-3">
                                        <User className="w-5 h-5 shrink-0 text-mauria-purple dark:text-muted-foreground" />
                                        <div>
                                            <span className="font-semibold text-muted-foreground text-sm">
                                                {t("drawerPlanningContent.teacher")}
                                            </span>
                                            <p className="text-foreground">
                                                {formatLessonTeacher(
                                                    eventInfo.teacher
                                                )}
                                            </p>
                                        </div>
                                    </div>
                                )}
                                {eventInfo.notes && (
                                    <div className="flex items-start gap-3">
                                        <NotebookText className="w-5 h-5 shrink-0 mt-0.5 text-mauria-purple dark:text-muted-foreground" />
                                        <div className="min-w-0">
                                            <span className="font-semibold text-muted-foreground text-sm">
                                                {t("drawerPlanningContent.notes")}
                                            </span>
                                            <p className="text-foreground whitespace-pre-line break-words">
                                                {eventInfo.notes}
                                            </p>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {(eventInfo.location ||
                                eventInfo.type ||
                                eventInfo.teacher ||
                                eventInfo.notes) && <Separator />}

                            <div className="grid w-full grid-cols-2 gap-2 min-w-0">
                                <div className="flex items-center gap-2 min-w-0">
                                    <CalendarDays className="w-4 h-4 shrink-0 text-mauria-purple dark:text-muted-foreground" />
                                    <div className="min-w-0">
                                        <span className="font-semibold text-muted-foreground text-xs">
                                            {t("drawerPlanningContent.date")}
                                        </span>
                                        <p className="text-foreground truncate">
                                            {format(
                                                new Date(eventInfo.details.start),
                                                "EEEE d MMM",
                                                { locale }
                                            )}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2 min-w-0">
                                    <Timer className="w-4 h-4 shrink-0 text-mauria-purple dark:text-muted-foreground" />
                                    <div className="min-w-0">
                                        <span className="font-semibold text-muted-foreground text-xs">
                                            {t("drawerPlanningContent.duration")}
                                        </span>
                                        <p className="text-foreground truncate">
                                            {(() => {
                                                const start = new Date(
                                                    eventInfo.details.start
                                                );
                                                const end = new Date(
                                                    eventInfo.details.end
                                                );
                                                const diffMs =
                                                    end.getTime() - start.getTime();
                                                const hours = Math.floor(
                                                    diffMs / (1000 * 60 * 60)
                                                );
                                                const minutes = Math.floor(
                                                    (diffMs % (1000 * 60 * 60)) /
                                                        (1000 * 60)
                                                );

                                                if (hours === 0) {
                                                    return `${minutes} min`;
                                                } else if (minutes === 0) {
                                                    return `${hours}h`;
                                                } else {
                                                    return `${hours}h${minutes
                                                        .toString()
                                                        .padStart(2, "0")}`;
                                                }
                                            })()}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2 min-w-0">
                                    <Clock className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                    <div className="min-w-0">
                                        <span className="font-semibold text-muted-foreground text-xs">
                                            {t("drawerPlanningContent.starting")}
                                        </span>
                                        <p className="text-foreground truncate">
                                            {format(
                                                new Date(eventInfo.details.start),
                                                "HH'h'mm",
                                                { locale }
                                            )}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2 min-w-0">
                                    <Clock className="w-4 h-4 shrink-0 text-destructive" />
                                    <div className="min-w-0">
                                        <span className="font-semibold text-muted-foreground text-xs">
                                            {t("drawerPlanningContent.ending")}
                                        </span>
                                        <p className="text-foreground truncate">
                                            {format(
                                                new Date(eventInfo.details.end),
                                                "HH'h'mm",
                                                { locale }
                                            )}
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {/* Personal events have no Aurion internals to show. */}
                            {!onEdit &&
                                isAurionEvent(eventInfo.details) &&
                                (showExtra ? (
                                    <EventExtraInfo lesson={eventInfo.details} />
                                ) : (
                                    <Button
                                        variant="outline"
                                        className="w-full"
                                        onClick={() => setRequested(true)}
                                    >
                                        <Info className="w-4 h-4" />
                                        {t("drawerPlanningContent.loadMore")}
                                    </Button>
                                ))}

                            {!onEdit && technicalDetailsEnabled && (
                                <details>
                                    <summary className="font-semibold cursor-pointer text-mauria-purple dark:text-muted-foreground flex items-center gap-2 hover:text-mauria-purple/80 dark:hover:text-muted-foreground transition-colors">
                                        <Info className="w-4 h-4" />
                                        {t(
                                            "drawerPlanningContent.technicalDetails"
                                        )}
                                        <ChevronDownIcon className="w-4 h-4 ml-auto" />
                                    </summary>
                                    <div className="mt-2 space-y-2">
                                        <div className="flex items-center gap-2 text-sm">
                                            <span className="font-medium">
                                                {t("common.id")} :
                                            </span>
                                            <span className="text-muted-foreground">
                                                {eventInfo.details.id}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-2 text-sm">
                                            <span className="font-medium">
                                                {t(
                                                    "drawerPlanningContent.formerTitle"
                                                )}{" "}
                                                :
                                            </span>
                                            <span className="text-muted-foreground">
                                                {eventInfo.details.title}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-2 text-sm">
                                            <span className="font-medium">
                                                {t("drawerPlanningContent.allDay")}{" "}
                                                :
                                            </span>
                                            <span className="text-muted-foreground">
                                                {eventInfo.details.allDay
                                                    ? t("common.yes")
                                                    : t("common.no")}
                                            </span>
                                        </div>
                                    </div>
                                </details>
                            )}
                        </div>

                        {(onEdit || onDelete) && (
                            <DrawerFooter className="shrink-0 flex-row gap-3 border-t border-border px-6 pt-4 pb-4">
                                {onEdit && (
                                    <Button variant="outline" onClick={onEdit}>
                                        <Pencil className="w-4 h-4" />
                                        {t("drawerPlanningContent.edit")}
                                    </Button>
                                )}
                                {onDelete && (
                                    <Button
                                        variant="destructive"
                                        onClick={onDelete}
                                    >
                                        <Trash2 className="w-4 h-4" />
                                        {t("drawerPlanningContent.delete")}
                                    </Button>
                                )}
                            </DrawerFooter>
                        )}

                    </>
                )}
            </DrawerContent>
        </Drawer>
    );
}
