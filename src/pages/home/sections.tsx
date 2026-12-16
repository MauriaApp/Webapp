import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { PreparedLesson } from "@/types/home";
import { MessageEntry } from "@/types/data";
import { JuniaStatus } from "@/lib/api/junia-status";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useMotionValue } from "framer-motion";
import {
    ChevronDown,
    Clock,
    Info,
    MapPin,
    Megaphone,
    Search,
    ServerCrash,
    WifiOff,
    type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
    formatElapsed,
    formatLessonLocation,
    formatLessonType,
} from "@/lib/utils/home";
import { useTranslation } from "react-i18next";
import { useCampus, WIFI_CAMPUS } from "@/lib/utils/campus";
import { EASE, EASE_EXIT, fadeIn, staggerGroup } from "@/lib/motion";
import { cn } from "@/lib/utils/cn";
import { useNavigate } from "react-router";

const MotionCard = motion(Card);
const MotionAlert = motion(Alert);

const containerVariants = staggerGroup;
const itemVariants = fadeIn;
// Section Header Component
export const SectionHeader = ({ title }: { title: string }) => (
    <motion.h2
        className="mb-4 text-2xl font-bold text-mauria-purple dark:text-white"
        variants={itemVariants}
    >
        {title}
    </motion.h2>
);

// Lesson Card Component
export const LessonCard = ({
    lesson,
    keyPrefix,
    onClick,
}: {
    lesson: PreparedLesson;
    keyPrefix: string;
    onClick: (lesson: PreparedLesson) => () => void;
}) => {
    // Aurion rooms read "A812 - Salle … - Campus …"; only the room itself
    // fits on the card. No room: no pin, the time row stays alone.
    const location = formatLessonLocation(lesson.location);
    return (
        <MotionCard
            key={`${lesson.courseTitle}-${lesson.time}-${keyPrefix}`}
            className="mb-4 cursor-pointer border-none bg-white p-4 shadow-md transition-transform duration-150 hover:-translate-y-0.5 dark:bg-mauria-card"
            variants={itemVariants}
            onClick={onClick(lesson)}
        >
            <div className="space-y-2">
                <div className="flex items-start justify-between">
                    <h4 className="font-semibold text-balance leading-tight pr-2">
                        {lesson.courseTitle}
                    </h4>
                    <Badge className="px-2 py-1 rounded-md text-xs font-medium bg-mauria-accent/20 text-black dark:text-white whitespace-nowrap">
                        {formatLessonType(lesson.type)}
                    </Badge>
                </div>

                <div className="grid grid-cols-[1fr_1fr] text-sm text-muted-foreground ">
                    <div className="flex min-w-0 items-center gap-1">
                        <Clock className="h-4 w-4 shrink-0" />
                        <span className="truncate font-medium">
                            {lesson.time}
                        </span>
                    </div>
                    {location && (
                        <div className="ml-4 flex min-w-0 items-center gap-1">
                            <MapPin className="h-4 w-4 shrink-0" />
                            <span className="truncate">{location}</span>
                        </div>
                    )}
                </div>
            </div>
        </MotionCard>
    );
};

// Lessons Section Component
export const LessonsSection = ({
    title,
    lessons,
    keyPrefix,
    onClick,
}: {
    title: string;
    lessons: PreparedLesson[];
    keyPrefix: string;
    onClick: (lesson: PreparedLesson) => () => void;
}) => (
    <motion.section className="mb-8" variants={containerVariants}>
        <SectionHeader title={title} />
        {lessons.map((lesson) => (
            <LessonCard
                key={`${lesson.courseTitle}-${lesson.time}`}
                lesson={lesson}
                keyPrefix={keyPrefix}
                onClick={onClick}
            />
        ))}
    </motion.section>
);

// Empty State Component
export const EmptyState = () => {
    const { t } = useTranslation();

    return (
        <motion.section className="mb-8" variants={containerVariants}>
            <SectionHeader title={t("homePage.nextClasses")} />
            <motion.div variants={itemVariants}>
                <Alert className="mb-4">
                    <Info className="h-4 w-4" />
                    <AlertTitle>
                        {t("homePage.nextClassesEmptyState")}
                    </AlertTitle>
                </Alert>
            </motion.div>
        </motion.section>
    );
};

// Welcome Header Component
export const WelcomeHeader = ({ firstName }: { firstName: string }) => {
    const { t } = useTranslation();

    return (
        <motion.h2
            className="mt-4 mb-6 text-3xl font-bold text-mauria-purple dark:text-white"
            variants={fadeIn}
        >
            {firstName ? (
                <>
                    {t("homePage.title")} {firstName} !
                </>
            ) : (
                t("welcome.welcome")
            )}
        </motion.h2>
    );
};

// Important Message Component
// How long a message stays on screen before the carousel moves to the next.
const MESSAGE_DURATION = 8; // seconds

// One carousel progress segment. The width only ever animates while the
// segment is the current one; leaving it freezes the bar where the fill
// had got to. The freeze reads the motion value's live value rather than
// dropping scaleX from `animate` — framer animates removed keys back to a
// base target with the prop's own transition, which snapped the bar to 0%
// in one frame and swallowed the fade out.
const Segment = ({
    active,
    autoplay,
    fillActive,
}: {
    active: boolean;
    autoplay: boolean;
    fillActive: boolean;
}) => {
    const scaleX = useMotionValue(0);
    // Wherever the fill had got to when the segment was left.
    const frozen = scaleX.get();
    const filling = active && autoplay && fillActive;

    return (
        <span className="block h-1 w-full overflow-hidden rounded-full bg-black/15 dark:bg-white/20">
            <motion.span
                className="block h-full origin-left rounded-full bg-mauria-purple dark:bg-white"
                style={{ scaleX }}
                initial={false}
                animate={{
                    scaleX: active
                        ? autoplay
                            ? filling
                                ? 1
                                : 0
                            : 1
                        : frozen,
                    opacity: active ? 1 : 0,
                }}
                transition={
                    active && autoplay
                        ? {
                              // Auto start: one frame at 0% and full
                              // opacity so the restart doesn't jump, then
                              // the fill runs linearly for the whole
                              // message.
                              scaleX: filling
                                  ? {
                                        duration: MESSAGE_DURATION,
                                        ease: "linear",
                                    }
                                  : { duration: 0 },
                              opacity: { duration: 0 },
                          }
                        : {
                              // Manual select: the width snaps to full,
                              // the opacity fades in. Deselect: frozen
                              // width, fade out. Both fades last as long
                              // as every other fade of the app (fadeIn).
                              scaleX: { duration: 0 },
                              opacity: active
                                  ? { duration: 1.0, ease: EASE }
                                  : { duration: 0.6, ease: EASE_EXIT },
                          }
                }
            />
        </span>
    );
};

export const ImportantMessage = ({
    messages = [],
}: {
    messages?: MessageEntry[];
}) => {
    const { t } = useTranslation();
    const [expanded, setExpanded] = useState(false);
    const [index, setIndex] = useState(0);
    // Tapping a segment pins that message and stops the rotation.
    const [autoplay, setAutoplay] = useState(true);
    const [fillActive, setFillActive] = useState(false);
    const contentRef = useRef<HTMLDivElement>(null);
    const [contentHeight, setContentHeight] = useState<number | null>(null);

    // AnimatePresence swaps the message from its own render pass, so a `layout`
    // prop on the Alert never re-measures it and the height snaps. Watch the
    // content instead and animate the wrapper height ourselves. The content
    // only exists while the dropdown is open, so re-observe it on each opening
    // — the first report measures it before the first message swap.
    useEffect(() => {
        const node = contentRef.current;
        if (!node) return;

        const observer = new ResizeObserver(([entry]) => {
            if (entry) setContentHeight(entry.contentRect.height);
        });
        observer.observe(node);
        return () => observer.disconnect();
    }, [expanded]);

    const count = messages.length;

    // The list can shrink between refetches — never point past its end.
    useEffect(() => {
        if (index > 0 && index > count - 1) {
            setIndex(0);
        }
    }, [count, index]);

    // Advance on a real timer rather than the progress bar's
    // onAnimationComplete: the app-level AnimatePresence (App.tsx) uses
    // initial={false}, which silently skips every motion component's mount
    // animation on the very first route render — including this bar on a
    // cold load — so its completion callback never fired and the carousel
    // stayed stuck on the first message until the page remounted (e.g. by
    // navigating away and back). A timeout always fires regardless.
    // Only while open: a closed row keeps naming the latest message.
    useEffect(() => {
        if (!expanded || !autoplay || count <= 1) return;
        const timer = setTimeout(() => {
            setIndex((i) => (i + 1) % count);
        }, MESSAGE_DURATION * 1000);
        return () => clearTimeout(timer);
    }, [expanded, autoplay, count, index]);

    // Same reasoning for the bar's fill animation: render it collapsed, then
    // flip it a frame later so the scaleX transition is always a real prop
    // change on an already-mounted element instead of a (possibly
    // suppressed) mount animation.
    useEffect(() => {
        setFillActive(false);
        if (!expanded || !autoplay || count <= 1) return;
        const id = requestAnimationFrame(() => setFillActive(true));
        return () => cancelAnimationFrame(id);
    }, [index, autoplay, count, expanded]);

    const current = messages[Math.min(index, Math.max(count - 1, 0))];
    const goTo = (target: number) => {
        setIndex(target);
        setAutoplay(false);
    };

    // Collapsing snaps back to the most recent message, so the closed row
    // always names it; reopening starts the rotation over.
    const toggle = () => {
        if (expanded) {
            setIndex(0);
            setAutoplay(true);
        } else {
            // Drop the height measured for the previous message, so the
            // first render of the body isn't animated from a stale one.
            setContentHeight(null);
        }
        setExpanded((v) => !v);
    };

    return (
        <motion.div
            variants={fadeIn}
            className="mb-8 rounded-lg bg-white dark:bg-mauria-alert oled:bg-black"
        >
            {/* The bars are the last thing the open box shows: tighten the
                Alert's bottom padding so they don't float above dead space. */}
            <MotionAlert
                className={cn(
                    "overflow-hidden border-none bg-mauria-accent/20 shadow-md dark:bg-mauria-alert",
                    expanded && "pb-2"
                )}
            >
                <button
                    type="button"
                    className="flex w-full cursor-pointer items-start justify-between gap-2 text-left"
                    aria-expanded={expanded}
                    onClick={toggle}
                >
                    {/* items-start + mt-0.5 centres the icon and the chevron
                        on the first line of a wrapped title: 16px glyph in a
                        20px line box (`leading-tight` on the title). */}
                    <div className="flex min-w-0 items-start gap-2">
                        <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-foreground" />
                        {/* Closed, the row must not grow: one line, ellipsis.
                            Open, the title is the full text and wraps.
                            `leading-tight` instead of AlertTitle's
                            `leading-none`, which would clip the descenders
                            once `overflow-hidden` kicks in. */}
                        <AlertTitle
                            className={cn(
                                "mb-0 break-words font-bold leading-tight text-black dark:text-white",
                                !expanded && "truncate"
                            )}
                            title={current?.title}
                        >
                            {current?.title ||
                                t("homePage.noImportantMessageTitle")}
                        </AlertTitle>
                    </div>
                    <ChevronDown
                        className={`mt-0.5 h-4 w-4 shrink-0 text-black/60 transition-transform duration-200 dark:text-white/60 ${expanded ? "rotate-180" : ""}`}
                    />
                </button>
                <AnimatePresence initial={false}>
                    {expanded && (
                        <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: "auto", opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.3, ease: EASE }}
                            className="overflow-hidden"
                        >
                            {/* mode="wait" so the box only resizes once the
                                old text is gone — the height then eases to
                                the new one. */}
                            <motion.div
                                className="overflow-hidden"
                                initial={false}
                                animate={{ height: contentHeight ?? "auto" }}
                                transition={{ duration: 0.35, ease: EASE }}
                            >
                                <div ref={contentRef}>
                                    <AnimatePresence
                                        mode="wait"
                                        initial={false}
                                    >
                                        <motion.div
                                            key={index}
                                            variants={fadeIn}
                                            initial="hidden"
                                            animate="show"
                                            exit="exit"
                                        >
                                            <AlertDescription className="pt-2 pl-6 text-black/80 dark:text-white/90">
                                                {current?.message ||
                                                    t(
                                                        "homePage.noImportantMessageBody"
                                                    )}
                                            </AlertDescription>
                                        </motion.div>
                                    </AnimatePresence>
                                </div>
                            </motion.div>

                            {count > 1 && (
                                <div className="mt-3 flex items-center gap-1.5">
                                    {messages.map((entry, i) => {
                                        const active = i === index;

                                        return (
                                            <button
                                                key={`${i}-${entry.title}`}
                                                type="button"
                                                aria-label={t(
                                                    "homePage.goToMessage",
                                                    {
                                                        index: i + 1,
                                                    }
                                                )}
                                                aria-current={active}
                                                onClick={() => goTo(i)}
                                                className="group flex h-3 flex-1 cursor-pointer items-center"
                                            >
                                                <Segment
                                                    active={active}
                                                    autoplay={autoplay}
                                                    fillActive={fillActive}
                                                />
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </motion.div>
                    )}
                </AnimatePresence>
            </MotionAlert>
        </motion.div>
    );
};

// Junia Status Warning Component
const JuniaWarning = ({
    Icon,
    title,
    body,
    since,
}: {
    Icon: LucideIcon;
    title: string;
    body: string;
    since: string | null;
}) => {
    const { t } = useTranslation();
    const [expanded, setExpanded] = useState(false);

    return (
        <motion.div
            variants={fadeIn}
            className="rounded-lg bg-white shadow-md dark:bg-mauria-alert oled:bg-black"
        >
            <Alert className="border-none bg-amber-500/20 dark:bg-amber-500/15">
                <button
                    type="button"
                    className="flex w-full cursor-pointer items-center justify-between gap-2 text-left"
                    aria-expanded={expanded}
                    onClick={() => setExpanded((v) => !v)}
                >
                    <div className="flex min-w-0 items-center gap-2">
                        <Icon className="h-4 w-4 shrink-0 text-foreground" />
                        <AlertTitle className="mb-0 font-bold text-black dark:text-white">
                            {title}
                        </AlertTitle>
                    </div>
                    <ChevronDown
                        className={`h-4 w-4 shrink-0 text-black/60 transition-transform duration-200 dark:text-white/60 ${expanded ? "rotate-180" : ""}`}
                    />
                </button>
                <AnimatePresence initial={false}>
                    {expanded && (
                        <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: "auto", opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.3, ease: EASE }}
                            className="overflow-hidden"
                        >
                            <AlertDescription className="pt-2 pl-6 text-black/80 dark:text-white/90">
                                {body}
                                {since && (
                                    <span className="mt-1 block font-medium">
                                        {t("homePage.downSince", {
                                            duration: formatElapsed(since),
                                        })}
                                    </span>
                                )}
                            </AlertDescription>
                        </motion.div>
                    )}
                </AnimatePresence>
            </Alert>
        </motion.div>
    );
};

export const JuniaStatusWarning = ({
    status,
}: {
    status?: JuniaStatus | null;
}) => {
    const { t } = useTranslation();
    const campus = useCampus();

    // Les problèmes Aurion sont globaux aux trois campus ; ceux du Wi-Fi ne
    // concernent que Lille.
    const warnings = [
        status?.aurionDown && {
            key: "aurion",
            Icon: ServerCrash,
            title: t("homePage.aurionDownTitle"),
            body: t("homePage.aurionDownBody"),
            since: status.aurionSince,
        },
        status?.wifiDown &&
            campus === WIFI_CAMPUS && {
                key: "wifi",
                Icon: WifiOff,
                title: t("homePage.wifiDownTitle"),
                body: t("homePage.wifiDownBody"),
                since: status.wifiSince,
            },
    ].filter((warning) => !!warning);

    if (warnings.length === 0) return null;

    // -mt-4 pulls the warnings closer to the important message, whose Alert
    // already ends with mb-8.
    return (
        <div className="-mt-4 mb-8 space-y-4">
            {warnings.map(({ key, ...warning }) => (
                <JuniaWarning key={key} {...warning} />
            ))}
        </div>
    );
};

// Free rooms shortcut. The planning page already owns that view (its header
// button switches to it), so the home page only routes there: the router state
// tells it to open on the free rooms instead of the calendar.
// Same box as the RU cards below it: p-4, gap-3, h-5 icon, text-sm semibold.
export const FreeRoomsButton = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();

    return (
        // -mt-4 cancels half of the previous block's mb-8: the dropdowns above
        // are 16px apart, and this button has to sit that close too. Not on
        // desktop, where the button sits next to the message instead of under
        // it: the negative margin would pull it above the message's top edge.
        <motion.div variants={fadeIn} className="-mt-4 mb-8 lg:mt-0">
            <Card className="border-none bg-white shadow-md transition-transform duration-150 hover:-translate-y-0.5 dark:bg-mauria-card">
                {/* A button inside the card, not a clickable div: the RU cards
                    are divs, but this one is new and free to be tabbable. */}
                <button
                    type="button"
                    className="flex w-full cursor-pointer items-center gap-3 rounded-lg p-4 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
                    onClick={() =>
                        navigate("/planning", { state: { view: "freeRooms" } })
                    }
                >
                    <Search className="h-5 w-5 shrink-0 text-mauria-purple dark:text-mauria-accent" />
                    <span className="text-sm font-semibold leading-tight text-foreground">
                        {t("homePage.findFreeRoom")}
                    </span>
                </button>
            </Card>
        </motion.div>
    );
};
