import "katex/dist/katex.min.css";
import { useEffect, useMemo, useState } from "react";
import type { KatexOptions } from "katex";

/** The slice of KaTeX this component uses, loaded on demand. */
type KatexRenderer = {
    renderToString: (tex: string, options?: KatexOptions) => string;
};

/**
 * One run of the text: either plain characters, or the LaTeX source of a math
 * expression and whether it was written as display math.
 */
interface Segment {
    value: string;
    latex: string | null;
    display: boolean;
}

/**
 * The math delimiters Moodle's MathJax filter writes: `\(...\)` inline,
 * `\[...\]` and `$$...$$` display. Single `$` is left alone — prose is full of
 * them (prices, "5$").
 */
const MATH_SEGMENT = /\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]|\$\$([\s\S]*?)\$\$/g;

function splitMath(text: string): Segment[] {
    const segments: Segment[] = [];
    let cursor = 0;
    for (const match of text.matchAll(MATH_SEGMENT)) {
        const start = match.index ?? 0;
        if (start > cursor) {
            segments.push({
                value: text.slice(cursor, start),
                latex: null,
                display: false,
            });
        }
        const inline = match[1];
        const display = match[2] ?? match[3];
        segments.push({
            value: match[0],
            // Moodle indents the source across lines; KaTeX wants one line.
            latex: (inline ?? display ?? "").replace(/\s+/g, " ").trim(),
            display: display !== undefined,
        });
        cursor = start + match[0].length;
    }
    if (cursor < text.length) {
        segments.push({ value: text.slice(cursor), latex: null, display: false });
    }
    return segments;
}

/**
 * Text that embeds LaTeX, as Moodle labels do. KaTeX is imported the first
 * time math actually shows up (the pdf.js pattern): the rest of the app never
 * downloads it. Until it lands, the expression keeps its source form instead
 * of vanishing.
 */
export function MathText({ text }: { text: string }) {
    const segments = useMemo(() => splitMath(text), [text]);
    const hasMath = segments.some((segment) => segment.latex !== null);
    const [katex, setKatex] = useState<KatexRenderer | null>(null);

    useEffect(() => {
        if (!hasMath) {
            return;
        }
        let cancelled = false;
        void import("katex")
            .then((module) => {
                if (cancelled) return;
                // Vite hands a CommonJS dependency back under `default`.
                setKatex(() => module.default ?? module);
            })
            .catch(() => {
                // Offline chunk fetch: the expression keeps its source form
                // rather than disappearing.
            });
        return () => {
            cancelled = true;
        };
    }, [hasMath]);

    const rendered = useMemo(
        () =>
            segments.map((segment) =>
                segment.latex === null || !katex
                    ? null
                    : katex.renderToString(segment.latex, {
                          displayMode: segment.display,
                          throwOnError: false,
                          strict: false,
                          trust: false,
                      })
            ),
        [segments, katex]
    );

    return (
        <>
            {segments.map((segment, index) => {
                const html = rendered[index];
                if (!html) {
                    return <span key={index}>{segment.value}</span>;
                }
                // A display formula keeps its own scroll box: labels sit in a
                // narrow card and long equations would widen the page.
                return (
                    <span
                        key={index}
                        className={segment.display ? "block overflow-x-auto" : ""}
                        dangerouslySetInnerHTML={{ __html: html }}
                    />
                );
            })}
        </>
    );
}
