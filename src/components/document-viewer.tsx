import { useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { FileQuestion, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProgressRing } from "@/components/progress-ring";
import { useTranslation } from "react-i18next";

/**
 * In-app preview of a file fetched from Junia Learning: PDFs are rendered by
 * pdf.js (a WebView has no built-in PDF viewer, so an `<embed>` would stay
 * blank in the native shells), images, audio, video and plain text use their
 * native elements. Anything else is left to the download button.
 */

type Kind = "pdf" | "image" | "audio" | "video" | "text" | "other";

const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"];
const AUDIO_EXTENSIONS = ["mp3", "m4a", "wav", "ogg", "opus", "aac"];
const VIDEO_EXTENSIONS = ["mp4", "webm", "mov"];
const TEXT_EXTENSIONS = ["txt", "csv", "md", "json", "log"];

function kindOf(contentType: string, filename: string): Kind {
    const type = contentType.toLowerCase();
    const extension = filename.toLowerCase().split(".").pop() ?? "";
    if (type.includes("pdf") || extension === "pdf") return "pdf";
    if (type.startsWith("image/") || IMAGE_EXTENSIONS.includes(extension)) {
        return "image";
    }
    if (type.startsWith("audio/") || AUDIO_EXTENSIONS.includes(extension)) {
        return "audio";
    }
    if (type.startsWith("video/") || VIDEO_EXTENSIONS.includes(extension)) {
        return "video";
    }
    if (type.startsWith("text/") || TEXT_EXTENSIONS.includes(extension)) {
        return "text";
    }
    return "other";
}

/**
 * Whether the viewer can render a file — asked before its view mounts, to
 * decide between the reader and a direct download. Moodle titles carry no
 * extension ("Présentation"), so this needs the bytes' content type, not the
 * label alone.
 */
export function previewable(contentType: string, filename: string): boolean {
    return kindOf(contentType, filename) !== "other";
}

export function DocumentViewer({
    blob,
    contentType,
    filename,
}: {
    blob: Blob;
    contentType: string;
    filename: string;
}) {
    const kind = kindOf(contentType, filename);
    const objectUrl = useMemo(() => URL.createObjectURL(blob), [blob]);
    useEffect(() => () => URL.revokeObjectURL(objectUrl), [objectUrl]);

    if (kind === "pdf") return <PdfPages blob={blob} />;
    if (kind === "image") {
        return (
            <img
                src={objectUrl}
                alt={filename}
                className="mx-auto max-h-[70vh] w-auto rounded-lg shadow-md"
            />
        );
    }
    if (kind === "audio") {
        return <audio controls src={objectUrl} className="w-full" />;
    }
    if (kind === "video") {
        return (
            <video src={objectUrl} controls className="w-full rounded-lg" />
        );
    }
    if (kind === "text") return <TextFile blob={blob} />;
    return <UnsupportedFile />;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.5;

function clampZoom(value: number): number {
    return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

/**
 * The pages of a PDF, glued vertically and rendered at the current zoom.
 *
 * Pinch is handled here, in the page, and not by the WebView: Capacitor
 * disables `pinchGestureRecognizer` on iOS and keeps the Android zoom off by
 * default, and neither can be scoped to one area anyway. Rendering at the
 * zoomed width (instead of scaling a canvas in CSS) keeps the text sharp.
 *
 * One-finger panning stays native on both axes (`pan-x pan-y`): the token
 * `pinch-zoom` is absent, so the browser never zooms the page itself and the
 * custom pinch keeps the two-finger gesture.
 */
function PdfPages({ blob }: { blob: Blob }) {
    const { t } = useTranslation();
    const scrollerRef = useRef<HTMLDivElement>(null);
    const holderRef = useRef<HTMLDivElement>(null);
    const pdfRef = useRef<PDFDocumentProxy | null>(null);
    const zoomRef = useRef(MIN_ZOOM);
    /**
     * Where the scroller must sit once the pages are re-rendered at the new
     * zoom: the content point the zoom was anchored on (the pinch midpoint
     * or the viewport centre for the buttons) has to stay where it was on
     * screen. The re-render empties the holder first, collapsing the scroll
     * to 0, so it is re-applied as every page comes back.
     */
    const scrollTargetRef = useRef<{ x: number; y: number } | null>(null);
    const [zoom, setZoom] = useState(MIN_ZOOM);
    const [pageCount, setPageCount] = useState(0);
    const [status, setStatus] = useState<"loading" | "rendering" | "error">(
        "loading"
    );

    zoomRef.current = zoom;

    // Parse the document once: zooming re-renders the pages, it does not
    // re-parse the 100 kB to 10 MB the blob holds.
    useEffect(() => {
        let cancelled = false;
        let task: PDFDocumentLoadingTask | null = null;
        pdfRef.current = null;
        setPageCount(0);
        setStatus("loading");

        const run = async () => {
            const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
            pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
            task = pdfjs.getDocument({
                data: new Uint8Array(await blob.arrayBuffer()),
            });
            const pdf = await task.promise;
            if (cancelled) return;
            pdfRef.current = pdf;
            setPageCount(pdf.numPages);
            setStatus("rendering");
        };

        void run().catch(() => {
            if (!cancelled) setStatus("error");
        });

        return () => {
            cancelled = true;
            pdfRef.current = null;
            void task?.destroy();
        };
    }, [blob]);

    // One canvas per page, at the width the holder actually has: `zoom`
    // widens it, so the canvas is rasterised at that size.
    useEffect(() => {
        const pdf = pdfRef.current;
        const holder = holderRef.current;
        const scroller = scrollerRef.current;
        if (!pdf || !holder || pageCount === 0) return;
        let cancelled = false;

        const run = async () => {
            holder.replaceChildren();
            const width = holder.clientWidth || 320;
            const ratio = Math.min(2, window.devicePixelRatio || 1);
            for (let index = 1; index <= pdf.numPages; index++) {
                if (cancelled) return;
                const page = await pdf.getPage(index);
                const base = page.getViewport({ scale: 1 });
                const viewport = page.getViewport({
                    scale: (width / base.width) * ratio,
                });
                const canvas = document.createElement("canvas");
                canvas.width = Math.floor(viewport.width);
                canvas.height = Math.floor(viewport.height);
                canvas.style.width = "100%";
                canvas.className = "block w-full bg-white";
                holder.appendChild(canvas);
                await page.render({ canvas, viewport }).promise;
                // The holder was emptied above, which reset the scroll: put
                // the anchored position back as the pages restore the
                // scrollable height.
                const target = scrollTargetRef.current;
                if (target && scroller) {
                    scroller.scrollLeft = target.x;
                    scroller.scrollTop = target.y;
                }
            }
            if (!cancelled) scrollTargetRef.current = null;
        };

        void run().catch(() => {
            if (!cancelled) setStatus("error");
        });

        return () => {
            cancelled = true;
        };
    }, [pageCount, zoom]);

    /**
     * Applies a new zoom around a point of the viewport (the pinch
     * midpoint), or around its centre when none is given (the buttons):
     * the content under that point stays put.
     */
    const zoomTo = (next: number, mid?: { x: number; y: number }) => {
        const scroller = scrollerRef.current;
        const clamped = clampZoom(next);
        const current = zoomRef.current;
        if (scroller && clamped !== current) {
            const rect = scroller.getBoundingClientRect();
            const vx = mid ? mid.x - rect.left : rect.width / 2;
            const vy = mid ? mid.y - rect.top : rect.height / 2;
            const ratio = clamped / current;
            scrollTargetRef.current = {
                x: (scroller.scrollLeft + vx) * ratio - vx,
                y: (scroller.scrollTop + vy) * ratio - vy,
            };
        }
        setZoom(clamped);
    };

    // Pinch: preview with a transform while the fingers move, commit the
    // scale on release so the pages are re-rendered sharp. The zoom is
    // anchored on the midpoint of the fingers — the content under it stays
    // under it, like a native zoom — instead of scaling from the top-left
    // corner, which glued the reader to the top of the document.
    useEffect(() => {
        const scroller = scrollerRef.current;
        if (!scroller) return;
        let gesture: {
            distance: number;
            zoom: number;
            preview: number;
            /** Content point (layout px) under the fingers at the start. */
            ax: number;
            ay: number;
            /** Viewport position of the midpoint, updated as the fingers move. */
            vx: number;
            vy: number;
        } | null = null;

        const spread = (touches: TouchList): number => {
            const [first, second] = [touches[0], touches[1]];
            if (!first || !second) return 0;
            return Math.hypot(
                first.clientX - second.clientX,
                first.clientY - second.clientY
            );
        };

        const midpoint = (touches: TouchList) => ({
            x: (touches[0].clientX + touches[1].clientX) / 2,
            y: (touches[0].clientY + touches[1].clientY) / 2,
        });

        const start = (event: TouchEvent) => {
            if (event.touches.length !== 2) return;
            // Keep the two-finger gesture for the reader: the pull-to-refresh
            // wrapper above would otherwise read it as a pull.
            event.stopPropagation();
            const rect = scroller.getBoundingClientRect();
            const mid = midpoint(event.touches);
            gesture = {
                distance: spread(event.touches),
                zoom: zoomRef.current,
                preview: zoomRef.current,
                ax: scroller.scrollLeft + (mid.x - rect.left),
                ay: scroller.scrollTop + (mid.y - rect.top),
                vx: mid.x - rect.left,
                vy: mid.y - rect.top,
            };
        };

        const move = (event: TouchEvent) => {
            if (!gesture || event.touches.length !== 2) return;
            event.preventDefault();
            event.stopPropagation();
            const ratio = spread(event.touches) / (gesture.distance || 1);
            gesture.preview = clampZoom(gesture.zoom * ratio);
            const scale = gesture.preview / gesture.zoom;
            const holder = holderRef.current;
            if (holder) {
                holder.style.transform = `scale(${scale})`;
            }
            // Keep the anchored content point under the midpoint while the
            // transform grows around the top-left corner.
            const rect = scroller.getBoundingClientRect();
            const mid = midpoint(event.touches);
            gesture.vx = mid.x - rect.left;
            gesture.vy = mid.y - rect.top;
            scroller.scrollLeft = gesture.ax * scale - gesture.vx;
            scroller.scrollTop = gesture.ay * scale - gesture.vy;
        };

        const end = () => {
            if (!gesture) return;
            const { preview, zoom: base, ax, ay, vx, vy } = gesture;
            gesture = null;
            const holder = holderRef.current;
            if (holder) holder.style.transform = "";
            if (preview === base) return;
            const scale = preview / base;
            scrollTargetRef.current = {
                x: ax * scale - vx,
                y: ay * scale - vy,
            };
            setZoom(preview);
        };

        scroller.addEventListener("touchstart", start, { passive: true });
        scroller.addEventListener("touchmove", move, { passive: false });
        scroller.addEventListener("touchend", end);
        scroller.addEventListener("touchcancel", end);
        return () => {
            scroller.removeEventListener("touchstart", start);
            scroller.removeEventListener("touchmove", move);
            scroller.removeEventListener("touchend", end);
            scroller.removeEventListener("touchcancel", end);
        };
    }, []);

    if (status === "error") {
        return (
            <p className="py-8 text-center text-sm text-muted-foreground">
                {t("learningPage.previewUnavailable")}
            </p>
        );
    }

    return (
        <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
                <span className="text-xs tabular-nums text-muted-foreground">
                    {Math.round(zoom * 100)}%
                </span>
                <div className="flex items-center gap-1">
                    <Button
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        onClick={() => zoomTo(zoomRef.current - ZOOM_STEP)}
                        disabled={zoom <= MIN_ZOOM}
                        aria-label={t("learningPage.zoomOut")}
                    >
                        <Minus className="size-4" />
                    </Button>
                    <Button
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        onClick={() => zoomTo(zoomRef.current + ZOOM_STEP)}
                        disabled={zoom >= MAX_ZOOM}
                        aria-label={t("learningPage.zoomIn")}
                    >
                        <Plus className="size-4" />
                    </Button>
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => zoomTo(MIN_ZOOM)}
                        disabled={zoom === MIN_ZOOM}
                    >
                        {t("learningPage.zoomFit")}
                    </Button>
                </div>
            </div>

            {status === "loading" && (
                <ProgressRing
                    value={0}
                    indeterminate
                    size={24}
                    className="mx-auto my-8 text-muted-foreground"
                    trackClassName="stroke-black/10 dark:stroke-white/20"
                />
            )}

            <div
                ref={scrollerRef}
                className="overflow-x-auto overscroll-x-contain"
                style={{ touchAction: "pan-x pan-y" }}
            >
                <div
                    ref={holderRef}
                    className="flex origin-top-left flex-col"
                    style={{ width: `${zoom * 100}%` }}
                />
            </div>
        </div>
    );
}

function TextFile({ blob }: { blob: Blob }) {
    const [text, setText] = useState<string | null>(null);
    useEffect(() => {
        let alive = true;
        void blob
            .text()
            .then((value) => {
                if (alive) setText(value);
            })
            .catch(() => {
                if (alive) setText("");
            });
        return () => {
            alive = false;
        };
    }, [blob]);

    if (text === null) {
        return (
            <ProgressRing
                value={0}
                indeterminate
                size={24}
                className="mx-auto my-8 text-muted-foreground"
                trackClassName="stroke-black/10 dark:stroke-white/20"
            />
        );
    }
    return (
        <pre className="max-h-[70vh] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-mauria-card p-4 text-xs shadow-md">
            {text}
        </pre>
    );
}

function UnsupportedFile() {
    const { t } = useTranslation();
    return (
        <div className="rounded-lg bg-mauria-card p-8 text-center shadow-md">
            <FileQuestion className="mx-auto mb-3 size-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
                {t("learningPage.previewUnavailable")}
            </p>
        </div>
    );
}
