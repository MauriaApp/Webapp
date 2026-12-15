import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
    CalendarSync,
    Check,
    Copy,
    Download,
    KeyRound,
    RefreshCw,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { Button } from "./ui/button";
import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "./ui/drawer";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "./ui/dialog";
import { Separator } from "./ui/separator";
import {
    AppleLogoFilled,
    GoogleCalendarLogo,
    OutlookLogo,
} from "./platform-logos";
import { Lesson } from "@/types/aurion";
import {
    ExportRange,
    exportCalendar,
    filterLessonsByRange,
    isAppleDevice,
    toWebcalUrl,
} from "@/lib/utils/exportCalendar";
import { fetchCalendarStatus, fetchCalendarUrl } from "@/lib/api/aurion";
import { useFetchProgress } from "@/lib/hooks/use-fetch-progress";
import { getFromStorage, saveToStorage } from "@/lib/utils/storage";
import { copyText } from "@/lib/utils/clipboard";
import { TutorialDialog } from "./tutorial-steps";

// The calendar apps the subscription link can be added to; each opens its
// step-by-step tutorial modal.
const TUTORIALS = [
    { id: "apple", Icon: AppleLogoFilled },
    { id: "google", Icon: GoogleCalendarLogo },
    { id: "outlook", Icon: OutlookLogo },
] as const;

const EXPORT_RANGES: readonly ExportRange[] = ["1w", "2w", "all"];

type Tutorial = (typeof TUTORIALS)[number]["id"];

/**
 * The site each tutorial's «@web …» chip copies, if any. The chip does not
 * link to it: on phones the OS hands the link to the installed calendar app
 * (Universal Links / App Links), which never offers the subscription option
 * the tutorial describes.
 */
const TUTORIAL_URLS: Record<Tutorial, string | null> = {
    apple: null,
    google: "https://calendar.google.com",
    outlook: "https://outlook.cloud.microsoft.com/calendar",
};

/**
 * "Exporter ou synchroniser le planning": two ways out of the planning page,
 * one drawer. The export downloads the current planning as a one-shot .ics
 * file; the sync hands out the permanent subscription URL that calendar
 * apps can poll on their own.
 */
export function DrawerExportPlanning({
    open,
    onOpenChange,
    lessons,
    busy,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** The planning to export; the sync does not need it. */
    lessons: Lesson[];
    /** Warm/fetch in progress: nothing to export yet. */
    busy: boolean;
}) {
    const { t } = useTranslation();
    const { fetches } = useFetchProgress();
    // The planning fetch's own progress (from the global fetch tracker)
    // drives the ring shown in the download button while it is disabled.
    // Missing entry (e.g. warm-up only): the ring spins indeterminate.
    const planningFetch = fetches.find((entry) => entry.name === "planning");

    // The URL is permanent and stored locally: the drawer shows the existing
    // link without a new request.
    const [calendarUrl, setCalendarUrl] = useState<string | null>(() =>
        getFromStorage("calendarUrl")
    );
    const [generatingCalendarUrl, setGeneratingCalendarUrl] = useState(false);
    const [calendarUrlCopied, setCalendarUrlCopied] = useState(false);
    const [calendarSyncBroken, setCalendarSyncBroken] = useState(false);
    const [tutorial, setTutorial] = useState<Tutorial | null>(null);
    const [tutorialPicker, setTutorialPicker] = useState(false);
    // The three tutorial buttons sit side by side only when all their labels
    // fit on one line; the hidden row below reports that.
    const [tutorialRow, setTutorialRow] = useState(false);
    const tutorialRowMeasure = useRef<HTMLDivElement>(null);
    const [passwordInfo, setPasswordInfo] = useState(false);
    const [exportRange, setExportRange] = useState<ExportRange>("all");

    const appleDevice = isAppleDevice();
    const filteredLessons = filterLessonsByRange(lessons, exportRange);

    // Ask the API whether this account's subscription stopped authenticating
    // (Aurion password changed) each time the drawer opens: the banner tells
    // the user to regenerate the link before their calendar goes quiet.
    useEffect(() => {
        if (!open) return;
        let cancelled = false;
        fetchCalendarStatus().then((broken) => {
            if (!cancelled) {
                setCalendarSyncBroken(broken);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [open]);

    // The hidden row is laid out at the buttons' natural width: if it
    // overflows the dialog, at least one label would wrap, and the visible
    // buttons stack instead. Re-measured on resize (rotation, split view).
    useLayoutEffect(() => {
        const row = tutorialRowMeasure.current;
        if (!tutorialPicker || !row) return;
        // A few spare pixels, so a row that only just fits does not look
        // crammed: below that margin the buttons stack.
        const measure = () =>
            setTutorialRow(row.scrollWidth + 8 <= row.clientWidth);
        measure();
        window.addEventListener("resize", measure);
        return () => window.removeEventListener("resize", measure);
    }, [tutorialPicker]);

    const handleExport = () => {
        void exportCalendar(lessons, exportRange);
    };

    const handleGenerateCalendarUrl = async () => {
        if (generatingCalendarUrl) return;
        setGeneratingCalendarUrl(true);
        const url = await fetchCalendarUrl();
        if (url) {
            saveToStorage("calendarUrl", url);
            setCalendarUrl(url);
            setCalendarSyncBroken(false);
            toast.success(t("schedulePage.exportDrawer.generated"));
        } else {
            toast.error(t("schedulePage.exportDrawer.generateError"));
        }
        setGeneratingCalendarUrl(false);
    };

    const handleCopyCalendarUrl = async () => {
        if (!calendarUrl) return;
        const copied = await copyText(calendarUrl);
        if (copied) {
            setCalendarUrlCopied(true);
            window.setTimeout(() => setCalendarUrlCopied(false), 2000);
        } else {
            toast.error(t("schedulePage.exportDrawer.copyError"));
        }
    };

    // Evaluated only when a tutorial is open: with `null` the key would
    // resolve to itself (a string) and break the steps rendering.
    const tutorialTitle = tutorial
        ? t(`schedulePage.exportDrawer.tutorial.${tutorial}.title`)
        : "";
    const tutorialSteps = tutorial
        ? (t(`schedulePage.exportDrawer.tutorial.${tutorial}.steps`, {
              returnObjects: true,
          }) as unknown)
        : [];
    const TutorialIcon = TUTORIALS.find(({ id }) => id === tutorial)?.Icon;

    // 0-100 while the planning fetch reports a percentage, null while the
    // fetch has not started reporting yet (the fill then pulses).
    const exportProgress = planningFetch
        ? Math.max(0, Math.min(100, planningFetch.progress))
        : null;

    const downloadLabel = busy
        ? t("schedulePage.exportDrawer.downloadButton")
        : lessons.length === 0
          ? t("schedulePage.exportDrawer.downloadButton")
          : filteredLessons.length === 0
            ? t("schedulePage.exportDrawer.noLessonsInRange")
            : t("schedulePage.exportDrawer.downloadButtonCount", {
                  count: filteredLessons.length,
              });

    return (
        <Drawer open={open} onOpenChange={onOpenChange}>
            <DrawerContent
                aria-describedby={undefined}
                className="mx-auto w-full max-w-[960px] bg-card max-h-[85dvh]"
            >
                <DrawerHeader className="shrink-0 px-6 pt-6 pb-3 text-left">
                    <DrawerTitle className="text-xl font-semibold">
                        {t("schedulePage.exportDrawer.title")}
                    </DrawerTitle>
                </DrawerHeader>
                <div className="flex-1 min-h-0 space-y-4 overflow-y-auto overscroll-contain touch-pan-y px-6 pb-6">
                    {calendarSyncBroken && (
                        <div className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2">
                            <span className="text-left text-xs font-medium text-destructive">
                                {t(
                                    "schedulePage.exportDrawer.brokenBanner"
                                )}
                            </span>
                        </div>
                    )}

                    <div className="space-y-2">
                        <span className="flex items-center gap-2 text-sm font-medium text-left">
                            <CalendarSync className="size-4 shrink-0" />
                            {t("schedulePage.exportDrawer.syncTitle")}
                        </span>
                        <span className="block text-xs text-muted-foreground text-left">
                            {t(
                                "schedulePage.exportDrawer.syncDescription"
                            )}
                        </span>
                        {!calendarUrl && (
                            <Button
                                size="sm"
                                variant="outline"
                                className="w-full"
                                onClick={handleGenerateCalendarUrl}
                                disabled={generatingCalendarUrl}
                            >
                                {generatingCalendarUrl ? (
                                    <RefreshCw className="animate-spin" />
                                ) : null}
                                {generatingCalendarUrl
                                    ? t(
                                          "schedulePage.exportDrawer.generating"
                                      )
                                    : t(
                                          "schedulePage.exportDrawer.generate"
                                      )}
                            </Button>
                        )}
                    </div>

                    {calendarUrl && (
                        <div className="space-y-2">
                            <div className="flex items-center gap-2 rounded-md border border-border/50 px-3 py-1">
                                <p className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
                                    {calendarUrl}
                                </p>
                                <Button
                                    size="icon"
                                    variant="ghost"
                                    className="size-7 shrink-0"
                                    onClick={handleCopyCalendarUrl}
                                    aria-label={t(
                                        "schedulePage.exportDrawer.copy"
                                    )}
                                >
                                    {calendarUrlCopied ? (
                                        <Check className="text-emerald-500" />
                                    ) : (
                                        <Copy />
                                    )}
                                </Button>
                            </div>
                            {appleDevice && (
                                <Button size="sm" className="w-full" asChild>
                                    <a href={toWebcalUrl(calendarUrl)}>
                                        <AppleLogoFilled className="size-4" />
                                        {t(
                                            "schedulePage.exportDrawer.openInAppleCalendar"
                                        )}
                                    </a>
                                </Button>
                            )}
                            <button
                                className="block text-left text-xs font-medium underline underline-offset-2"
                                onClick={() => setPasswordInfo(true)}
                            >
                                {t(
                                    "schedulePage.exportDrawer.passwordInfo.link"
                                )}
                            </button>
                            <button
                                className="block text-left text-xs font-medium underline underline-offset-2"
                                onClick={() => setTutorialPicker(true)}
                            >
                                {t(
                                    "schedulePage.exportDrawer.tutorial.title"
                                )}
                            </button>
                        </div>
                    )}

                    <Separator />

                    <div className="space-y-2">
                        <span className="flex items-center gap-2 text-sm font-medium text-left">
                            <Download className="size-4 shrink-0" />
                            {t("schedulePage.exportDrawer.downloadTitle")}
                        </span>
                        <span className="block text-xs text-muted-foreground text-left">
                            {t(
                                "schedulePage.exportDrawer.downloadDescription"
                            )}
                        </span>
                    </div>

                    <div className="space-y-2">
                        <ToggleGroup
                            size="sm"
                            type="single"
                            value={exportRange}
                            onValueChange={(value) => {
                                if (value) setExportRange(value as ExportRange);
                            }}
                            className="grid w-full grid-cols-3 gap-0 overflow-hidden rounded-md border border-input"
                            aria-label={t(
                                "schedulePage.exportDrawer.rangeLabel"
                            )}
                        >
                            {EXPORT_RANGES.map((range) => (
                                <ToggleGroupItem
                                    key={range}
                                    value={range}
                                    className="h-8 w-full rounded-none border-l border-input px-2 text-xs first:rounded-l-md first:border-l-0 last:rounded-r-md data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
                                >
                                    {t(
                                        `schedulePage.exportDrawer.ranges.${range}`
                                    )}
                                </ToggleGroupItem>
                            ))}
                        </ToggleGroup>
                        <Button
                            size="sm"
                            variant="outline"
                            className="relative w-full overflow-hidden"
                            onClick={handleExport}
                            disabled={filteredLessons.length === 0 || busy}
                        >
                            {/* The download progress fills the button from
                                the left instead of a spinner, so the label
                                stays perfectly centered and never shifts. */}
                            {busy && (
                                <span
                                    aria-hidden="true"
                                    className={`absolute inset-y-0 left-0 bg-primary/40 ${
                                        exportProgress === null
                                            ? "animate-pulse"
                                            : ""
                                    }`}
                                    style={{
                                        width:
                                            exportProgress === null
                                                ? "35%"
                                                : `${exportProgress}%`,
                                        // Inline rather than a Tailwind class:
                                        // `transition-[width]` would win over
                                        // the button's `transition-colors` in
                                        // twMerge and kill the hover transition.
                                        transition: "width 0.2s ease-out",
                                    }}
                                />
                            )}
                            <span className="relative w-4" aria-hidden="true" />
                            <span className="relative">{downloadLabel}</span>
                            <span className="relative w-4" aria-hidden="true" />
                        </Button>
                    </div>
                </div>
            </DrawerContent>
            <Dialog open={tutorialPicker} onOpenChange={setTutorialPicker}>
                {tutorialPicker && (
                    <DialogContent className="max-w-sm">
                        <DialogHeader className="text-left">
                            <DialogTitle>
                                {t(
                                    "schedulePage.exportDrawer.tutorial.title"
                                )}
                            </DialogTitle>
                        </DialogHeader>
                        <div className="relative">
                            {/* Natural-width copy, never visible: whether it
                                overflows decides the layout below. */}
                            <div
                                ref={tutorialRowMeasure}
                                aria-hidden="true"
                                className="pointer-events-none invisible absolute inset-x-0 top-0 flex gap-2 overflow-hidden"
                            >
                                {TUTORIALS.map(({ id, Icon }) => (
                                    <Button
                                        key={id}
                                        size="sm"
                                        variant="outline"
                                        tabIndex={-1}
                                        className="h-auto shrink-0 flex-col gap-1 px-2 py-2 text-xs leading-tight"
                                    >
                                        <Icon className="size-4" />
                                        {t(
                                            `schedulePage.exportDrawer.tutorial.${id}.label`
                                        )}
                                    </Button>
                                ))}
                            </div>
                            <div
                                className={
                                    tutorialRow
                                        ? "flex gap-2"
                                        : "flex flex-col gap-2"
                                }
                            >
                                {TUTORIALS.map(({ id, Icon }) => (
                                    <Button
                                        key={id}
                                        size="sm"
                                        variant="outline"
                                        className={
                                            tutorialRow
                                                ? "h-auto flex-1 flex-col gap-1 px-2 py-2 text-xs leading-tight"
                                                : "justify-start"
                                        }
                                        onClick={() => {
                                            setTutorialPicker(false);
                                            setTutorial(id);
                                        }}
                                    >
                                        <Icon className="size-4" />
                                        {t(
                                            `schedulePage.exportDrawer.tutorial.${id}.label`
                                        )}
                                    </Button>
                                ))}
                            </div>
                        </div>
                    </DialogContent>
                )}
            </Dialog>
            {tutorial !== null && (
                <TutorialDialog
                    open
                    onOpenChange={() => setTutorial(null)}
                    title={tutorialTitle}
                    note={
                        TUTORIAL_URLS[tutorial]
                            ? t("schedulePage.exportDrawer.tutorial.webOnly")
                            : undefined
                    }
                    url={TUTORIAL_URLS[tutorial]}
                    steps={tutorialSteps}
                    icon={TutorialIcon}
                />
            )}
            <Dialog
                open={passwordInfo}
                onOpenChange={setPasswordInfo}
            >
                {passwordInfo && (
                    <DialogContent className="max-w-sm">
                        <DialogHeader className="text-left">
                            <DialogTitle className="flex items-center gap-2">
                                <KeyRound className="size-5" />
                                {t(
                                    "schedulePage.exportDrawer.passwordInfo.title"
                                )}
                            </DialogTitle>
                        </DialogHeader>
                        <p className="text-left text-sm text-muted-foreground">
                            {t(
                                "schedulePage.exportDrawer.passwordInfo.intro"
                            )}
                        </p>
                        <ol className="list-decimal space-y-2 pl-5 text-left text-sm text-muted-foreground">
                            {(Array.isArray(
                                t(
                                    "schedulePage.exportDrawer.passwordInfo.steps",
                                    { returnObjects: true }
                                )
                            )
                                ? (t(
                                      "schedulePage.exportDrawer.passwordInfo.steps",
                                      { returnObjects: true }
                                  ) as string[])
                                : []
                            ).map((step, index) => (
                                <li key={index}>{step}</li>
                            ))}
                        </ol>
                    </DialogContent>
                )}
            </Dialog>
        </Drawer>
    );
}
