import { ComponentType } from "react";
import { JuniaLearningLogo } from "@/components/platform-logos";
import {
    BookOpen,
    CalendarDays,
    GraduationCap,
    Moon,
    Plug,
    Printer,
    Sparkles,
} from "lucide-react";

/**
 * Glyphs a changelog item can request with a leading `[token]`, written in the
 * `changelogs` content stored in Supabase.
 *
 * Only glyphs the app already imports elsewhere are listed: each lucide icon
 * is its own module and the package is marked side-effect free, so reusing them
 * adds nothing to the bundle — and a dynamic lookup over the whole namespace
 * would drag its ~1500 icons in instead. Brand marks are allowed on the same
 * contract: they take a `className` and draw with `currentColor`.
 */
const UPDATE_ICONS: Record<string, ComponentType<{ className?: string }>> = {
    sparkles: Sparkles,
    grades: GraduationCap,
    calendar: CalendarDays,
    book: BookOpen,
    learning: JuniaLearningLogo,
    printer: Printer,
    theme: Moon,
    plug: Plug,
};

/** Leading marker only: a bracket later in the text stays plain text. */
const MARKER = /^\[([a-z0-9-]+)\]\s*/i;

/**
 * One line of a changelog section, `<li>` included.
 *
 * The marker is drawn here rather than by the browser: `list-disc` would keep
 * its own inset inside the list padding, so bullets and icons could never sit on
 * the same column. A fixed 1rem box — the width of a lucide glyph — holds either
 * the icon or a dot, so every line keeps one indent whatever the marker.
 *
 * The 1rem box plus the `gap-3` of the row is the same rhythm as a section
 * header's icon (`size-4` + `gap-3`): markers line up under the header glyph and
 * the text under the header label.
 *
 * The dot is nudged 7px down to sit on the line's centre (`text-sm` line box),
 * matching the glyph's 2px offset on its 16px box.
 *
 * Marker and icon take the text colour (`--foreground`, pure black on the light
 * theme): a hardcoded black would vanish on the OLED and Midnight themes.
 */
export function UpdateItem({ text }: { text: string }) {
    const match = text.match(MARKER);
    const token = match?.[1]?.toLowerCase() ?? "";
    const Icon = token ? UPDATE_ICONS[token] : undefined;
    const label = Icon && match ? text.slice(match[0].length) : text;

    return (
        <li className="flex gap-3">
            <span className="flex w-4 shrink-0 justify-center text-foreground">
                {Icon ? (
                    <Icon className="mt-0.5 size-4" />
                ) : (
                    <span className="mt-[7px] size-1.5 rounded-full bg-current" />
                )}
            </span>
            <span>{label}</span>
        </li>
    );
}
