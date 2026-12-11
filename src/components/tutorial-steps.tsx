/**
 * The tutorial presentation shared by the calendar drawer and the AI
 * connection page: one step renderer, one dialog.
 *
 * A step is plain text with two inline conventions, written in the locales:
 *
 *  - «@token label» renders as an app-UI chip — the glyph the real app shows
 *    next to the label, from `CHIP_ICONS`;
 *  - «…» alone renders as a plain chip, for a label with no glyph;
 *  - **…** between chips is emphasized.
 *
 * A step that opens a web page rather than an installed app passes that page's
 * address, and the chip copies it instead of linking: on phones the OS hands a
 * link to the installed app (Universal Links / App Links), which never shows
 * the option the tutorial describes.
 */

import { ComponentType, useState } from "react";
import {
    CalendarDays,
    CalendarPlus,
    Check,
    CircleEllipsis,
    Copy,
    ExternalLink,
    Plug,
    Plus,
    Puzzle,
    Radio,
    Search,
    Settings,
} from "lucide-react";

import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "./ui/dialog";
import { copyText } from "@/lib/utils/clipboard";

/**
 * Glyphs a step can inline with «@token label», mirroring the real app UI.
 */
const CHIP_ICONS: Record<
    string,
    ComponentType<{ className?: string }>
> = {
    calendar: CalendarDays,
    calendarPlus: CalendarPlus,
    check: Check,
    circleEllipsis: CircleEllipsis,
    plug: Plug,
    plus: Plus,
    puzzle: Puzzle,
    radio: Radio,
    search: Search,
    settings: Settings,
};

const chipClass =
    "inline-flex items-center gap-1 rounded-md border border-border/60 bg-muted px-1.5 py-0.5 text-[0.85em] font-medium";

/**
 * A step's web address. The whole chip copies the address instead of opening
 * the site: the option the step describes only exists in the web UI, and on
 * phones the OS would hand the link to the installed app instead.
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
 * One tutorial step, with the UI elements it references (« … ») rendered as
 * button-like chips. `url` is the tutorial's web address, if it has one: the
 * «@web …» token becomes a copy chip pointing at it.
 *
 * `inline` lays the parts out as running text instead of a wrapping flex row:
 * in a row every text chunk is its own flex item, so a period right after a
 * chip can be pushed to the next line.
 */
export function StepText({
    text,
    url,
    inline = false,
}: {
    text: string;
    url?: string | null;
    inline?: boolean;
}) {
    const parts = text.split(/«([^»]*)»/g);
    return (
        <span
            className={inline ? undefined : "flex flex-wrap items-center gap-1"}
        >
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

/**
 * The step-by-step dialog. `steps` is what i18next returns for a `steps` key
 * with `returnObjects: true` — a `string[]` in practice, but typed as unknown,
 * and a missing key comes back as the key itself.
 */
export function TutorialDialog({
    open,
    onOpenChange,
    title,
    note,
    url,
    steps,
    icon: Icon,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    /** Shown above the list, e.g. "web only, not in the installed app". */
    note?: string;
    url?: string | null;
    steps: unknown;
    icon?: ComponentType<{ className?: string }>;
}) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-sm">
                <DialogHeader className="text-left">
                    <DialogTitle className="flex items-center gap-2">
                        {Icon && <Icon className="size-5" />}
                        {title}
                    </DialogTitle>
                </DialogHeader>
                {note && (
                    <p className="text-left text-xs font-medium">{note}</p>
                )}
                <ol className="list-decimal space-y-2 pl-5 text-left text-sm text-muted-foreground">
                    {(Array.isArray(steps) ? steps : []).map((step, index) => (
                        <li key={index}>
                            <StepText text={step} url={url} />
                        </li>
                    ))}
                </ol>
            </DialogContent>
        </Dialog>
    );
}
