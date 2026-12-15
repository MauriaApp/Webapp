import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { DoorOpen, Users } from "lucide-react";

import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { SearchInput } from "@/components/search-input";
import {
    Drawer,
    DrawerContent,
    DrawerDescription,
    DrawerHeader,
    DrawerTitle,
} from "@/components/ui/drawer";
import { fadeIn, staggerGroup } from "@/lib/motion";
import { cn } from "@/lib/utils/cn";
import { SCHEDULE_SEARCH_CAMPUSES, useCampus } from "@/lib/utils/campus";
import { fetchBuildings, fetchRoomsForBuilding } from "@/lib/api/findmyroom";
import {
    computeBookableUntil,
    formatBuildingName,
    formatRoomName,
    formatTimeOfDay,
    getCommonPrefixTokenCount,
    isBuildingOnCampus,
    isRedundantAllDayDuration,
    splitHighlight,
    stripRedundantFreeLabel,
} from "@/lib/utils/findmyroom";
import {
    PauseAnchor,
    findPause,
    pickRoomSuggestions,
    useFreeRoomsSuggestionsEnabled,
} from "@/lib/utils/free-rooms-suggestions";
import { applyExtraTime, useExtraTimeEnabled } from "@/lib/utils/extra-time";
import { usePlanning } from "@/lib/hooks/use-planning";
import { useColles, useResolvedPlanning } from "@/lib/hooks/use-colles";
import { Building, Room } from "@/types/findmyroom";
import { ScheduleSearch } from "./schedule-search";

// Typing shouldn't fire a request per keystroke: the index is in the API's
// memory, but the round trip still isn't free.
const DEBOUNCE_MS = 300;

// Availability thresholds mirrored from findmyroom's own badge logic
// (>=50% good, >=20% limited, otherwise almost full).
function getAvailabilityLevel(dispo: number, total: number) {
    if (total === 0) return "unknown";
    const ratio = dispo / total;
    if (ratio >= 0.5) return "good";
    if (ratio >= 0.2) return "warning";
    return "critical";
}

// Free rooms first, closed ones (nothing to do with them today) last.
const STATUS_ORDER: Record<Room["statut"], number> = {
    DISPONIBLE: 0,
    OCCUPEE: 1,
    FERMEE: 2,
};

const LEVEL_STYLES: Record<string, string> = {
    good: "text-mauria-green",
    warning: "text-mauria-accent",
    critical: "text-destructive",
    unknown: "text-muted-foreground",
};

const LEVEL_PROGRESS: Record<string, string> = {
    good: "[&>div]:bg-mauria-green",
    warning: "[&>div]:bg-mauria-accent",
    critical: "[&>div]:bg-destructive",
    unknown: "",
};

function BuildingCardSkeleton() {
    return (
        <Card className="flex flex-col gap-3 border-none bg-white p-4 shadow-md dark:bg-mauria-card">
            <div className="flex items-center justify-between">
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-4 w-12" />
            </div>
            <Skeleton className="h-2 w-full rounded-full" />
        </Card>
    );
}

/** Renders a findmyroom sentence with its one figure (time/duration) bolded. */
function HighlightedText({
    text,
    isEnglish,
}: {
    text: string;
    isEnglish: boolean;
}) {
    const parts = splitHighlight(text, isEnglish);
    if (!parts) return <>{text}</>;

    return (
        <>
            {parts.prefix}
            <strong className="font-semibold text-foreground">
                {parts.highlight}
            </strong>
            {parts.suffix}
        </>
    );
}

function RoomRow({
    room,
    displayName,
    isEnglish,
}: {
    room: Room;
    displayName: string;
    isEnglish: boolean;
}) {
    const { t } = useTranslation();
    const isFree = room.statut === "DISPONIBLE";
    // Past its closing time: findmyroom still says "libre jusqu'à 20:00",
    // which is only noise once that time has gone by.
    const isClosed = room.statut === "FERMEE";
    const info = isEnglish
        ? room.libre_jusqua_en || room.libre_jusqua
        : room.libre_jusqua;
    const duration = isEnglish
        ? room.duree_max_en || room.duree_max
        : room.duree_max;
    const bookableUntil =
        info && duration
            ? computeBookableUntil(info, duration, isEnglish)
            : null;
    // "Réservable toute la journée" only ever restates "libre jusqu'à
    // <heure>" shown just above — not worth a second line.
    const showDuration = !!duration && !isRedundantAllDayDuration(duration);

    return (
        <div
            className={cn(
                "flex items-center gap-3 rounded-lg border p-3",
                isFree
                    ? "border-mauria-green/30 bg-mauria-green/5"
                    : isClosed
                      ? "border-border bg-muted/40"
                      : "border-destructive/30 bg-destructive/5"
            )}
        >
            <span
                className={cn(
                    "h-2.5 w-2.5 shrink-0 rounded-full",
                    isFree
                        ? "bg-mauria-green"
                        : isClosed
                          ? "bg-muted-foreground/50"
                          : "bg-destructive"
                )}
                aria-hidden
            />
            <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-semibold text-foreground">
                        {displayName}
                    </p>
                    {room.capacite != null && (
                        <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                            <Users className="h-3 w-3" />
                            {room.capacite}
                        </span>
                    )}
                </div>
                {room.type_salle && (
                    <p className="truncate text-xs text-muted-foreground">
                        {room.type_salle}
                    </p>
                )}
            </div>
            <div className="shrink-0 text-right">
                <p
                    className={cn(
                        "text-xs font-semibold",
                        isFree
                            ? "text-mauria-green"
                            : isClosed
                              ? "text-muted-foreground"
                              : "text-destructive"
                    )}
                >
                    {isFree
                        ? t("schedulePage.freeRooms.statusFree")
                        : isClosed
                          ? t("schedulePage.freeRooms.statusClosed")
                          : t("schedulePage.freeRooms.statusBusy")}
                </p>
                {info && !isClosed && (
                    <p className="text-xs text-muted-foreground">
                        <HighlightedText
                            text={stripRedundantFreeLabel(info, isFree)}
                            isEnglish={isEnglish}
                        />
                    </p>
                )}
                {showDuration &&
                    !isClosed &&
                    (bookableUntil ? (
                        <p className="text-[11px] italic text-muted-foreground">
                            {t("schedulePage.freeRooms.untilPrefix")}{" "}
                            <strong className="font-semibold text-foreground">
                                {bookableUntil}
                            </strong>
                        </p>
                    ) : (
                        <p className="text-[11px] italic text-muted-foreground">
                            <HighlightedText
                                text={duration}
                                isEnglish={isEnglish}
                            />
                        </p>
                    ))}
            </div>
        </div>
    );
}

export function FreeRoomsView() {
    const { t, i18n } = useTranslation();
    const isEnglish = i18n.language === "en";
    const [selectedBuilding, setSelectedBuilding] = useState<Building | null>(
        null
    );
    const [isDrawerOpen, setIsDrawerOpen] = useState(false);
    // Empty search = the buildings and their occupancy; anything typed hands
    // the screen over to the schedule search below.
    const [rawQuery, setRawQuery] = useState("");
    const [query, setQuery] = useState("");
    const campus = useCampus();
    const canSearch = SCHEDULE_SEARCH_CAMPUSES.includes(campus);
    // The suggestion block follows the clock, not only the data: it opens on
    // its own 20 min before the lesson ends.
    const [now, setNow] = useState(() => new Date());

    useEffect(() => {
        const interval = window.setInterval(
            () => setNow(new Date()),
            60 * 1000
        );
        return () => window.clearInterval(interval);
    }, []);

    useEffect(() => {
        const timeout = window.setTimeout(
            () => setQuery(rawQuery.trim()),
            DEBOUNCE_MS
        );
        return () => window.clearTimeout(timeout);
    }, [rawQuery]);

    const {
        data: buildings = [],
        isLoading: buildingsLoading,
        isError: buildingsError,
    } = useQuery<Building[]>({
        queryKey: ["findmyroom", "buildings"],
        queryFn: async () => {
            // Null = request failed: surface it instead of caching "empty".
            const buildings = await fetchBuildings();
            if (!buildings) throw new Error("findmyroom request failed");
            return buildings;
        },
        // Each failed attempt costs ~10s upstream: show the error on the
        // first one, the 30s refetch below keeps retrying in the background.
        retry: false,
        staleTime: 20 * 1000,
        gcTime: 1000 * 60 * 10,
        refetchInterval: 30 * 1000,
        placeholderData: (previousData) => previousData,
    });

    // findmyroom mixes every campus behind one building list: only keep the
    // buildings of the campus selected in the settings.
    const campusBuildings = useMemo(
        () =>
            buildings.filter((building) =>
                isBuildingOnCampus(building.code, campus)
            ),
        [buildings, campus]
    );

    const {
        data: roomsData,
        isLoading: roomsLoading,
        isError: roomsError,
    } = useQuery({
        queryKey: ["findmyroom", "rooms", selectedBuilding?.code],
        queryFn: async () => {
            const rooms = await fetchRoomsForBuilding(selectedBuilding!.code);
            if (!rooms) throw new Error("findmyroom request failed");
            return rooms;
        },
        enabled: !!selectedBuilding,
        retry: false,
        staleTime: 20 * 1000,
        gcTime: 1000 * 60 * 10,
        refetchInterval: isDrawerOpen ? 30 * 1000 : false,
    });

    const sortedRooms = useMemo(() => {
        if (!roomsData?.salles) return [];
        return [...roomsData.salles].sort((a, b) => {
            if (a.statut !== b.statut) {
                return STATUS_ORDER[a.statut] - STATUS_ORDER[b.statut];
            }
            return a.salle.localeCompare(b.salle);
        });
    }, [roomsData]);

    // Every room in a building shares a redundant leading code (e.g. all of
    // IC2's rooms start with "IC2_") that we can drop once the building is
    // already shown as the drawer's context.
    const roomPrefixTokens = useMemo(
        () => getCommonPrefixTokenCount(sortedRooms.map((room) => room.salle)),
        [sortedRooms]
    );

    // Same cached planning as the home and planning pages, khôlles and
    // "tiers temps" included: a khôlle filling the gap means no pause, and a
    // stretched exam ends later.
    const planned = usePlanning();
    const resolvedLessons = useResolvedPlanning(planned);
    const extraTimeEnabled = useExtraTimeEnabled();
    const colles = useColles();
    const lessons = useMemo(
        () => [
            ...applyExtraTime(resolvedLessons, extraTimeEnabled),
            ...colles,
        ],
        [resolvedLessons, extraTimeEnabled, colles]
    );

    const suggestionsEnabled = useFreeRoomsSuggestionsEnabled();
    const pause = useMemo(
        () => findPause(lessons, buildings, now),
        [lessons, buildings, now]
    );
    // Both anchors are tried, but one building answers both: the one holding
    // the lesson being left, else the one being headed to.
    const suggestionBuilding = useMemo(() => {
        const code =
            pause?.leaving?.buildingCode ?? pause?.next?.buildingCode ?? null;
        if (!code) return null;
        return buildings.find((building) => building.code === code) ?? null;
    }, [buildings, pause]);

    const { data: suggestionRooms } = useQuery({
        queryKey: ["findmyroom", "rooms", suggestionBuilding?.code],
        queryFn: async () => {
            const rooms = await fetchRoomsForBuilding(suggestionBuilding!.code);
            if (!rooms) throw new Error("findmyroom request failed");
            return rooms;
        },
        enabled: suggestionsEnabled && !!suggestionBuilding && !query,
        retry: false,
        staleTime: 20 * 1000,
        gcTime: 1000 * 60 * 10,
        refetchInterval: 30 * 1000,
    });

    const suggestions = useMemo(
        () =>
            pause && suggestionRooms
                ? pickRoomSuggestions(suggestionRooms.salles, pause)
                : [],
        [pause, suggestionRooms]
    );

    // Searching hands the screen over to the schedule search: the block would
    // only be in the way.
    const showSuggestions =
        suggestionsEnabled && query.length === 0 && suggestions.length > 0;

    const suggestionReason = (anchor: PauseAnchor): string => {
        if (anchor === pause?.next) {
            return "schedulePage.freeRooms.suggestions.nearNext";
        }
        // The lesson being left is still running during the 20 min lead.
        return anchor === pause?.leaving && pause.start > now
            ? "schedulePage.freeRooms.suggestions.nearCurrent"
            : "schedulePage.freeRooms.suggestions.nearPrevious";
    };

    const handleBuildingClick = (building: Building) => {
        setSelectedBuilding(building);
        setIsDrawerOpen(true);
    };

    return (
        <motion.div
            variants={staggerGroup}
            initial="hidden"
            animate="show"
            className="space-y-4 pb-4"
        >
            {canSearch && (
                <motion.div variants={fadeIn}>
                    <SearchInput
                        value={rawQuery}
                        onChange={(e) => setRawQuery(e.target.value)}
                        placeholder={t(
                            "schedulePage.freeRooms.search.placeholder"
                        )}
                        aria-label={t(
                            "schedulePage.freeRooms.search.placeholder"
                        )}
                        autoComplete="off"
                        autoCorrect="off"
                        spellCheck={false}
                    />
                </motion.div>
            )}

            {canSearch && query.length > 0 ? (
                <ScheduleSearch query={query} />
            ) : (
                <>
                {showSuggestions && (
                    <motion.div variants={fadeIn} className="space-y-2">
                        <p className="text-sm font-semibold text-foreground">
                            {t("schedulePage.freeRooms.suggestions.title")}
                        </p>
                        {suggestions.map((suggestion) => (
                            <Card
                                key={suggestion.room.salle}
                                className="flex items-start gap-3 border-none bg-white p-4 shadow-md dark:bg-mauria-card"
                            >
                                <DoorOpen className="mt-0.5 h-5 w-5 shrink-0 text-mauria-purple dark:text-mauria-accent" />
                                <div className="min-w-0">
                                    <p className="truncate text-sm font-semibold text-foreground">
                                        {suggestion.name}
                                        <span className="ml-2 text-xs font-normal text-muted-foreground">
                                            {formatBuildingName(
                                                suggestionBuilding?.nom ?? ""
                                            )}
                                        </span>
                                    </p>
                                    <p className="truncate text-xs text-muted-foreground">
                                        {t(suggestionReason(suggestion.anchor), {
                                            room: suggestion.anchor.room,
                                        })}
                                    </p>
                                </div>
                            </Card>
                        ))}
                        <p className="px-1 text-xs text-muted-foreground">
                            {t("schedulePage.freeRooms.suggestions.footnote")}
                        </p>
                    </motion.div>
                )}

                {buildingsError && (
                    <motion.p
                        variants={fadeIn}
                        className="text-center text-sm text-destructive"
                    >
                        {t("schedulePage.freeRooms.error")}
                    </motion.p>
                )}

                <motion.div
                    variants={fadeIn}
                    className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
                >
                    {buildingsLoading &&
                        Array.from({ length: 4 }).map((_, i) => (
                            <BuildingCardSkeleton key={i} />
                        ))}

                    {!buildingsLoading &&
                        campusBuildings.map((building) => {
                            // Every room past its closing time: the building is
                            // closed, not full.
                            const isClosed =
                                building.total > 0 &&
                                (building.fermees ?? 0) >= building.total;
                            const level = isClosed
                                ? "unknown"
                                : getAvailabilityLevel(
                                      building.dispo,
                                      building.total
                                  );
                            return (
                                <Card
                                    key={building.code}
                                    onClick={() => handleBuildingClick(building)}
                                    className="flex cursor-pointer flex-col gap-3 border-none bg-white p-4 shadow-md transition-transform duration-150 hover:-translate-y-0.5 dark:bg-mauria-card"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex min-w-0 items-center gap-2">
                                            <DoorOpen className="h-5 w-5 shrink-0 text-mauria-purple dark:text-mauria-accent" />
                                            <span className="truncate text-sm font-semibold text-foreground">
                                                {formatBuildingName(building.nom)}
                                            </span>
                                        </div>
                                        <span
                                            className={cn(
                                                "shrink-0 text-sm font-bold",
                                                LEVEL_STYLES[level]
                                            )}
                                        >
                                            {isClosed
                                                ? t(
                                                      "schedulePage.freeRooms.buildingClosed"
                                                  )
                                                : `${building.dispo}/${building.total}`}
                                        </span>
                                    </div>
                                    <Progress
                                        value={building.pourcentage}
                                        className={cn(
                                            "h-2",
                                            LEVEL_PROGRESS[level]
                                        )}
                                    />
                                </Card>
                            );
                        })}
                </motion.div>

                {!buildingsLoading &&
                    campusBuildings.length === 0 &&
                    !buildingsError && (
                        <motion.p
                            variants={fadeIn}
                            className="text-center text-sm text-muted-foreground"
                        >
                            {t("schedulePage.freeRooms.empty")}
                        </motion.p>
                    )}
                </>
            )}

            <Drawer open={isDrawerOpen} onOpenChange={setIsDrawerOpen}>
                <DrawerContent className="mx-auto w-full max-w-[960px] bg-card max-h-[85dvh]">
                    {selectedBuilding && (
                        <>
                            <DrawerHeader className="shrink-0 border-b border-border px-6 pt-6 pb-3 text-left">
                                <DrawerTitle className="text-xl font-semibold">
                                    {formatBuildingName(selectedBuilding.nom)}
                                </DrawerTitle>
                                <DrawerDescription>
                                    {roomsData
                                        ? t(
                                              "schedulePage.freeRooms.updatedAt",
                                              {
                                                  time: formatTimeOfDay(
                                                      roomsData.heure,
                                                      isEnglish
                                                  ),
                                              }
                                          )
                                        : t("schedulePage.freeRooms.loading")}
                                </DrawerDescription>
                            </DrawerHeader>

                            <div className="flex-1 min-h-0 space-y-2 overflow-y-auto overscroll-contain touch-pan-y px-6 pt-4 pb-6">
                                {roomsLoading &&
                                    Array.from({ length: 4 }).map((_, i) => (
                                        <Skeleton
                                            key={i}
                                            className="h-16 w-full rounded-lg"
                                        />
                                    ))}

                                {roomsError && (
                                    <p className="text-center text-sm text-destructive">
                                        {t("schedulePage.freeRooms.error")}
                                    </p>
                                )}

                                {!roomsLoading &&
                                    sortedRooms.map((room) => (
                                        <RoomRow
                                            key={room.salle}
                                            room={room}
                                            displayName={formatRoomName(
                                                room.salle,
                                                roomPrefixTokens
                                            )}
                                            isEnglish={isEnglish}
                                        />
                                    ))}
                            </div>
                        </>
                    )}
                </DrawerContent>
            </Drawer>
        </motion.div>
    );
}
