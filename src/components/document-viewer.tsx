import { useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentLoadingTask } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { FileQuestion, Loader2 } from "lucide-react";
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

function PdfPages({ blob }: { blob: Blob }) {
    const { t } = useTranslation();
    const holderRef = useRef<HTMLDivElement>(null);
    const [status, setStatus] = useState<"loading" | "rendering" | "error">(
        "loading"
    );

    useEffect(() => {
        let cancelled = false;
        let task: PDFDocumentLoadingTask | null = null;
        const holder = holderRef.current;
        if (!holder) return;
        holder.replaceChildren();
        setStatus("loading");

        const run = async () => {
            const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
            pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
            task = pdfjs.getDocument({
                data: new Uint8Array(await blob.arrayBuffer()),
            });
            const pdf = await task.promise;
            if (cancelled) return;
            setStatus("rendering");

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
                canvas.className = "rounded-lg bg-white shadow-md";
                holder.appendChild(canvas);
                await page.render({ canvas, viewport }).promise;
            }
        };

        void run().catch(() => {
            if (!cancelled) setStatus("error");
        });

        return () => {
            cancelled = true;
            void task?.destroy();
        };
    }, [blob]);

    if (status === "error") {
        return (
            <p className="py-8 text-center text-sm text-muted-foreground">
                {t("learningPage.previewUnavailable")}
            </p>
        );
    }
    return (
        <div className="space-y-3">
            {status === "loading" && (
                <Loader2 className="mx-auto my-8 size-6 animate-spin text-muted-foreground" />
            )}
            <div ref={holderRef} className="space-y-3" />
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
            <Loader2 className="mx-auto my-8 size-6 animate-spin text-muted-foreground" />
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
