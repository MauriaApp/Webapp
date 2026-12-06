import { ComponentType, useEffect, useState } from "react";
import {
    CalendarDays,
    CalendarPlus,
    CalendarSync,
    Check,
    CircleEllipsis,
    Copy,
    Download,
    ExternalLink,
    KeyRound,
    Plus,
    Radio,
    RefreshCw,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { Button } from "./ui/button";
import {
    Drawer,
    DrawerContent,
    DrawerDescription,
    DrawerHeader,
    DrawerTitle,
} from "./ui/drawer";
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
import { exportCalendar } from "@/lib/utils/exportCalendar";
import { fetchCalendarStatus, fetchCalendarUrl } from "@/lib/api/aurion";
import { useFetchProgress } from "@/lib/hooks/use-fetch-progress";
import { getFromStorage, saveToStorage } from "@/lib/utils/storage";
import { ProgressRing } from "./progress-ring";

// The calendar apps the subscription link can be added to; each opens its
// step-by-step tutorial modal.
const TUTORIALS = [
    { id: "apple", Icon: AppleLogoFilled },
    { id: "google", Icon: GoogleCalendarLogo },
    { id: "outlook", Icon: OutlookLogo },
] as const;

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
 * Icons that a step can inline in a chip, via the «@token label» syntax,
 * mirroring the glyphs of the real app UI.
 */
const CHIP_ICONS: Record<
    string,
    ComponentType<{ className?: string }>
> = {
    calendar: CalendarDays,
    calendarPlus: CalendarPlus,
    check: Check,
    circleEllipsis: CircleEllipsis,
    plus: Plus,
    radio: Radio,
};

const chipClass =
    "inline-flex items-center gap-1 rounded-md border border-border/60 bg-muted px-1.5 py-0.5 text-[0.85em] font-medium";

/**
 * One tutorial step, with the UI elements it references (« … ») rendered as
 * button-like chips. The quoted content is either a text label — shown as
 * written — or «@icon label», which shows the element's glyph next to its
 * name. Text between the chips is emphasized with ** … **.
 */
function StepText({ text, tutorial }: { text: string; tutorial: Tutorial }) {
    const parts = text.split(/«([^»]*)»/g);
    return (
        <span className="flex flex-wrap items-center gap-1">
            {parts.map((part, index) => {
                if (index % 2 === 0) {
                    return part ? (
                        <span key={index}>
                            {part.split(/\*\*(.*?)\*\*/g).map((piece, i) =>
                                i % 2 === 1 ? (
                                    <strong key={i} className="font-semibold">
                                        {piece}
                                    </strong>
                                ) : (
                                    piece
                                )
                            )}
                        </span>
                    ) : null;
                }
                const content = part.trim();
                const iconMatch = content.match(/^@(\w+)\s*(.*)$/);
                if (iconMatch) {
                    const token = iconMatch[1] ?? "";
                    const label = iconMatch[2];
                    const url = TUTORIAL_URLS[tutorial];
                    if (token === "web" && url) {
                        return <WebChip key={index} url={url} label={label} />;
                    }
                    const Icon = CHIP_ICONS[token];
                    if (Icon) {
                        return (
                            <span key={index} className={chipClass}>
                                <Icon className="size-3.5" />
                                {label && <span>{label}</span>}
                            </span>
                        );
                    }
                }
                return (
                    <span key={index} className={chipClass}>
                        {content}
                    </span>
                );
            })}
        </span>
    );
}

// Legacy copy path for WebViews (the Capacitor shell on iOS/Android) where
// navigator.clipboard is unavailable or refuses to run; execCommand must
// execute inside the user gesture, so keep it synchronous.
function copyWithExecCommand(text: string): boolean {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    try {
        return document.execCommand("copy");
    } finally {
        document.body.removeChild(textarea);
    }
}

async function copyText(text: string): Promise<boolean> {
    try {
        if (navigator.clipboard) {
            await navigator.clipboard.writeText(text);
            return true;
        }
        return copyWithExecCommand(text);
    } catch {
        return copyWithExecCommand(text);
    }
}

/**
 * A step's web address. The whole chip copies the address instead of opening
 * the site: these subscription options only exist in the web UI, and on
 * phones the OS hands a link to the installed calendar app (Universal Links /
 * App Links), which has no such option.
 */
function WebChip({ url, label }: { url: string; label: string }) {
    const [copied, setCopied] = useState(false);

    const handleCopy = async () => {
        if (!(await copyText(url))) return;
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
    };

    return (
        <button
            type="button"
            onClick={handleCopy}
            className={`${chipClass} cursor-pointer hover:bg-border/60`}
        >
            <ExternalLink className="size-3.5" />
            {label && <span>{label}</span>}
            {copied ? (
                <Check className="size-3.5 text-emerald-500" />
            ) : (
                <Copy className="size-3.5" />
            )}
        </button>
    );
}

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
    const [passwordInfo, setPasswordInfo] = useState(false);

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

    const handleExport = () => {
        void exportCalendar(lessons);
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

    return (
        <Drawer open={open} onOpenChange={onOpenChange}>
            <DrawerContent>
                <DrawerHeader className="text-left">
                    <DrawerTitle>
                        {t("schedulePage.exportDrawer.title")}
                    </DrawerTitle>
                    <DrawerDescription>
                        {t("schedulePage.exportDrawer.description")}
                    </DrawerDescription>
                </DrawerHeader>
                <div className="space-y-4 px-4 pb-4">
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
                        <Button
                            size="sm"
                            variant="outline"
                            className="w-full"
                            onClick={handleExport}
                            disabled={lessons.length === 0 || busy}
                        >
                            {/* Permanent slots on both sides so the label
                                stays perfectly centered and never shifts
                                when the ring appears. */}
                            <span className="w-4">
                                {busy && (
                                    <ProgressRing
                                        value={planningFetch?.progress ?? 0}
                                        indeterminate={!planningFetch}
                                        size={16}
                                        strokeWidth={2.5}
                                        trackClassName="stroke-border"
                                    />
                                )}
                            </span>
                            {t("schedulePage.exportDrawer.downloadButton")}
                            <span className="w-4" aria-hidden="true" />
                        </Button>
                    </div>

                    <Separator />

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
                            <button
                                className="text-left text-xs font-medium underline underline-offset-2"
                                onClick={() => setPasswordInfo(true)}
                            >
                                {t(
                                    "schedulePage.exportDrawer.passwordInfo.link"
                                )}
                            </button>
                            <p className="text-left text-xs font-medium">
                                {t(
                                    "schedulePage.exportDrawer.tutorial.title"
                                )}
                            </p>
                            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-2">
                                {TUTORIALS.map(({ id, Icon }) => (
                                    <Button
                                        key={id}
                                        size="sm"
                                        variant="outline"
                                        className="h-auto flex-col gap-1 py-2 text-xs"
                                        onClick={() => setTutorial(id)}
                                    >
                                        <Icon className="size-4" />
                                        {t(
                                            `schedulePage.exportDrawer.tutorial.${id}.label`
                                        )}
                                    </Button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </DrawerContent>
            <Dialog
                open={tutorial !== null}
                onOpenChange={(dialogOpen) => {
                    if (!dialogOpen) setTutorial(null);
                }}
            >
                {tutorial !== null && (
                    <DialogContent className="max-w-sm">
                        <DialogHeader className="text-left">
                            <DialogTitle className="flex items-center gap-2">
                                {TutorialIcon && (
                                    <TutorialIcon className="size-5" />
                                )}
                                {tutorialTitle}
                            </DialogTitle>
                        </DialogHeader>
                        {TUTORIAL_URLS[tutorial] && (
                            <p className="text-left text-xs font-medium">
                                {t(
                                    "schedulePage.exportDrawer.tutorial.webOnly"
                                )}
                            </p>
                        )}
                        <ol className="list-decimal space-y-2 pl-5 text-left text-sm text-muted-foreground">
                            {(Array.isArray(tutorialSteps)
                                ? tutorialSteps
                                : []
                            ).map((step, index) => (
                                <li key={index}>
                                    <StepText text={step} tutorial={tutorial} />
                                </li>
                            ))}
                        </ol>
                    </DialogContent>
                )}
            </Dialog>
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
