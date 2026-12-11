import { getDateLocale } from "@/lib/utils/translations";
import { DrawerContent, DrawerTitle, Drawer } from "./ui/drawer";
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
                className="max-h-[92dvh]"
            >
                {eventInfo && (
                    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-6 touch-pan-y [-webkit-overflow-scrolling:touch]">
                        <DrawerTitle className="text-2xl font-bold mb-6 text-mauria-purple dark:text-white oled:text-gray-100 flex items-center gap-2">
                            <BookOpen className="w-6 h-6" />
                            {eventInfo.courseTitle}
                        </DrawerTitle>

                        <div className="mb-4 space-y-2">
                            {eventInfo.location && (
                                <div className="flex items-center gap-3 px-3 py-1">
                                    <MapPin className="w-5 h-5 shrink-0 text-mauria-purple dark:text-gray-300 oled:text-gray-300" />
                                    <div>
                                        <span className="font-semibold text-muted-foreground text-sm">
                                            {t("drawerPlanningContent.place")}
                                        </span>
                                        <p className="text-gray-900 dark:text-white">
                                            {eventInfo.location}
                                        </p>
                                    </div>
                                </div>
                            )}
                            {eventInfo.type && (
                                <div className="flex items-center gap-3 px-3 py-1">
                                    <Tag className="w-5 h-5 shrink-0 text-mauria-purple dark:text-gray-300 oled:text-gray-300" />
                                    <div>
                                        <span className="font-semibold text-muted-foreground text-sm">
                                            {t("drawerPlanningContent.type")}
                                        </span>
                                        <p className="text-gray-900 dark:text-white">
                                            {formatLessonType(eventInfo.type)}
                                        </p>
                                    </div>
                                </div>
                            )}
                            {eventInfo.teacher && (
                                <div className="flex items-center gap-3 px-3 py-1">
                                    <User className="w-5 h-5 shrink-0 text-mauria-purple dark:text-gray-300 oled:text-gray-300" />
                                    <div>
                                        <span className="font-semibold text-muted-foreground text-sm">
                                            {t("drawerPlanningContent.teacher")}
                                        </span>
                                        <p className="text-gray-900 dark:text-white">
                                            {formatLessonTeacher(
                                                eventInfo.teacher
                                            )}
                                        </p>
                                    </div>
                                </div>
                            )}
                            {eventInfo.notes && (
                                <div className="flex items-start gap-3 px-3 py-1">
                                    <NotebookText className="w-5 h-5 shrink-0 mt-0.5 text-mauria-purple dark:text-gray-300 oled:text-gray-300" />
                                    <div className="min-w-0">
                                        <span className="font-semibold text-muted-foreground text-sm">
                                            {t("drawerPlanningContent.notes")}
                                        </span>
                                        <p className="text-gray-900 dark:text-white whitespace-pre-line break-words">
                                            {eventInfo.notes}
                                        </p>
                                    </div>
                                </div>
                            )}
                        </div>

                        {(eventInfo.location ||
                            eventInfo.type ||
                            eventInfo.teacher ||
                            eventInfo.notes) && <Separator className="my-6" />}

                        <div className="p-4 rounded-lg grid w-full grid-cols-2 gap-2 min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                                <CalendarDays className="w-4 h-4 shrink-0 text-mauria-purple dark:text-gray-300 oled:text-gray-300" />
                                <div className="min-w-0">
                                    <span className="font-semibold text-muted-foreground text-xs">
                                        {t("drawerPlanningContent.date")}
                                    </span>
                                    <p className="text-gray-900 dark:text-white truncate">
                                        {format(
                                            new Date(eventInfo.details.start),
                                            "EEEE d MMM",
                                            { locale }
                                        )}
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-2 min-w-0">
                                <Timer className="w-4 h-4 shrink-0 text-mauria-purple dark:text-gray-300" />
                                <div className="min-w-0">
                                    <span className="font-semibold text-muted-foreground text-xs">
                                        {t("drawerPlanningContent.duration")}
                                    </span>
                                    <p className="text-gray-900 dark:text-white truncate">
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
                                <Clock className="w-4 h-4 shrink-0 text-green-600 dark:text-green-400 oled:text-gray-300" />
                                <div className="min-w-0">
                                    <span className="font-semibold text-muted-foreground text-xs">
                                        {t("drawerPlanningContent.starting")}
                                    </span>
                                    <p className="text-gray-900 dark:text-white truncate">
                                        {format(
                                            new Date(eventInfo.details.start),
                                            "HH'h'mm",
                                            { locale }
                                        )}
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-2 min-w-0">
                                <Clock className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400 oled:text-gray-300" />
                                <div className="min-w-0">
                                    <span className="font-semibold text-muted-foreground text-xs">
                                        {t("drawerPlanningContent.ending")}
                                    </span>
                                    <p className="text-gray-900 dark:text-white truncate">
                                        {format(
                                            new Date(eventInfo.details.end),
                                            "HH'h'mm",
                                            { locale }
                                        )}
                                    </p>
                                </div>
                            </div>
                        </div>

                        {(onEdit || onDelete) && (
                            <div className="mt-6 grid grid-cols-2 gap-3">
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
                            </div>
                        )}

                        {/* Personal events have no Aurion internals to show. */}
                        {!onEdit &&
                            isAurionEvent(eventInfo.details) &&
                            (showExtra ? (
                                <EventExtraInfo lesson={eventInfo.details} />
                            ) : (
                                <Button
                                    variant="outline"
                                    className="mt-6 w-full"
                                    onClick={() => setRequested(true)}
                                >
                                    <Info className="w-4 h-4" />
                                    {t("drawerPlanningContent.loadMore")}
                                </Button>
                            ))}

                        {!onEdit && technicalDetailsEnabled && (
                            <details className="mt-6">
                                <summary className="font-semibold cursor-pointer text-mauria-purple dark:text-gray-300 oled:text-gray-200 flex items-center gap-2 hover:text-mauria-purple/80 dark:hover:text-gray-300 oled:hover:text-gray-200 transition-colors">
                                    <Info className="w-4 h-4" />
                                    {t(
                                        "drawerPlanningContent.technicalDetails"
                                    )}
                                    <ChevronDownIcon className="w-4 h-4 ml-auto" />
                                </summary>
                                <div className="mt-3 space-y-2 p-3 rounded-lg">
                                    <div className="flex items-center gap-2 text-sm">
                                        <span className="font-medium">
                                            {t("common.id")} :
                                        </span>
                                        <span className="text-gray-600 dark:text-gray-400">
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
                                        <span className="text-gray-600 dark:text-gray-400">
                                            {eventInfo.details.title}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-2 text-sm">
                                        <span className="font-medium">
                                            {t("drawerPlanningContent.allDay")}{" "}
                                            :
                                        </span>
                                        <span className="text-gray-600 dark:text-gray-400">
                                            {eventInfo.details.allDay
                                                ? "Oui"
                                                : "Non"}
                                        </span>
                                    </div>
                                </div>
                            </details>
                        )}
                    </div>
                )}
            </DrawerContent>
        </Drawer>
    );
}
