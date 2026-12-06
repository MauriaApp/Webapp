import { ComponentType, useEffect, useState } from "react";
import {
    CalendarDays,
    CalendarPlus,
    CalendarSync,
    Check,
    Copy,
    Download,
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
import { getFromStorage, saveToStorage } from "@/lib/utils/storage";

// The calendar apps the subscription link can be added to; each opens its
// step-by-step tutorial modal.
const TUTORIALS = [
    { id: "apple", Icon: AppleLogoFilled },
    { id: "google", Icon: GoogleCalendarLogo },
    { id: "outlook", Icon: OutlookLogo },
] as const;

type Tutorial = (typeof TUTORIALS)[number]["id"];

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
    radio: Radio,
};

const chipClass =
    "mx-0.5 inline-flex items-center gap-1 rounded-md border border-border/60 bg-muted px-1.5 py-0.5 text-[0.85em] font-medium";

/**
 * One tutorial step, with the UI elements it references (« … ») rendered as
 * button-like chips. The quoted content is either a text label — shown as
 * written — or «@icon label», which shows the element's glyph next to its
 * name.
 */
function StepText({ text }: { text: string }) {
    const parts = text.split(/«([^»]*)»/g);
    return (
        <>
            {parts.map((part, index) => {
                if (index % 2 === 0) {
                    return <span key={index}>{part}</span>;
                }
                const content = part.trim();
                const iconMatch = content.match(/^@(\w+)\s*(.*)$/);
                if (iconMatch) {
                    const Icon = CHIP_ICONS[iconMatch[1] ?? ""];
                    const label = iconMatch[2];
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
        </>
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

    // The URL is permanent and stored locally: the drawer shows the existing
    // link without a new request.
    const [calendarUrl, setCalendarUrl] = useState<string | null>(() =>
        getFromStorage("calendarUrl")
    );
    const [generatingCalendarUrl, setGeneratingCalendarUrl] = useState(false);
    const [calendarUrlCopied, setCalendarUrlCopied] = useState(false);
    const [calendarSyncBroken, setCalendarSyncBroken] = useState(false);
    const [tutorial, setTutorial] = useState<Tutorial | null>(null);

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
        try {
            await navigator.clipboard.writeText(calendarUrl);
            setCalendarUrlCopied(true);
            window.setTimeout(() => setCalendarUrlCopied(false), 2000);
        } catch {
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
                <DrawerHeader>
                    <DrawerTitle>
                        {t("schedulePage.exportDrawer.title")}
                    </DrawerTitle>
                    <DrawerDescription>
                        {t("schedulePage.exportDrawer.description")}
                    </DrawerDescription>
                </DrawerHeader>
                <div className="space-y-4 px-4 pb-6">
                    <div className="flex items-center justify-between gap-4">
                        <div className="flex min-w-0 flex-1 items-center gap-3 [&_svg]:size-7!">
                            <Download className="h-5 w-5 shrink-0" />
                            <div className="flex min-w-0 flex-col items-start">
                                <span className="text-sm font-medium text-left">
                                    {t(
                                        "schedulePage.exportDrawer.downloadTitle"
                                    )}
                                </span>
                                <span className="text-xs text-muted-foreground text-left">
                                    {t(
                                        "schedulePage.exportDrawer.downloadDescription"
                                    )}
                                </span>
                            </div>
                        </div>
                        <Button
                            size="sm"
                            variant="outline"
                            className="shrink-0"
                            onClick={handleExport}
                            disabled={lessons.length === 0 || busy}
                        >
                            {t("schedulePage.exportDrawer.downloadButton")}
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

                    <div className="flex items-center justify-between gap-4">
                        <div className="flex min-w-0 flex-1 items-center gap-3 [&_svg]:size-7!">
                            <CalendarSync className="h-5 w-5 shrink-0" />
                            <div className="flex min-w-0 flex-col items-start">
                                <span className="text-sm font-medium text-left">
                                    {t("schedulePage.exportDrawer.syncTitle")}
                                </span>
                                <span className="text-xs text-muted-foreground text-left">
                                    {t(
                                        "schedulePage.exportDrawer.syncDescription"
                                    )}
                                </span>
                            </div>
                        </div>
                        {!calendarUrl && (
                            <Button
                                size="sm"
                                variant="outline"
                                className="shrink-0"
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
                            <div className="flex items-center gap-2 rounded-md border border-border/50 px-3 py-2">
                                <p className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
                                    {calendarUrl}
                                </p>
                                <Button
                                    size="icon"
                                    variant="ghost"
                                    className="size-8 shrink-0"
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
                            <p className="text-left text-xs text-muted-foreground">
                                {t(
                                    "schedulePage.exportDrawer.passwordNote"
                                )}
                            </p>
                            <p className="text-left text-xs font-medium">
                                {t(
                                    "schedulePage.exportDrawer.tutorial.title"
                                )}
                            </p>
                            <div className="grid grid-cols-3 gap-2">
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
                        <DialogHeader>
                            <DialogTitle className="flex items-center gap-2">
                                {TutorialIcon && (
                                    <TutorialIcon className="size-5" />
                                )}
                                {tutorialTitle}
                            </DialogTitle>
                        </DialogHeader>
                        <ol className="list-decimal space-y-2 pl-5 text-left text-sm text-muted-foreground">
                            {(Array.isArray(tutorialSteps)
                                ? tutorialSteps
                                : []
                            ).map((step, index) => (
                                <li key={index}>
                                    <StepText text={step} />
                                </li>
                            ))}
                        </ol>
                    </DialogContent>
                )}
            </Dialog>
        </Drawer>
    );
}
