/**
 * pdf.js declares its API for the default entry only; the `legacy` build
 * (the one that runs in the Android/iOS WebViews behind the native shells)
 * exports the same module.
 */
declare module "pdfjs-dist/legacy/build/pdf.mjs" {
    export * from "pdfjs-dist";
}
