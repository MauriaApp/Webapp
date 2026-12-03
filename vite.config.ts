import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "path";

// https://vitejs.dev/config/
export default defineConfig(() => {
    const basePath = process.env.VITE_BASE_PATH ?? "/";

    return {
        base: basePath,
        plugins: [react()],
        resolve: {
            alias: {
                "@": resolve(__dirname, "./src"),
            },
        },
        build: {
            outDir: "dist",
            rollupOptions: {
                output: {
                    entryFileNames: "assets/mauriajs.js",
                    // The stylesheet keeps its fixed name (native shell and
                    // Cloudflare purge target it); anything else — the pdf.js
                    // worker, future fonts or images — stays content-hashed so
                    // two assets can never overwrite each other.
                    assetFileNames: (asset) => {
                        const name = asset.names[0] ?? "";
                        if (name.endsWith(".css")) return "assets/mauriacss.css";
                        // nginx has no MIME type for .mjs and serves it as
                        // octet-stream, which module workers refuse to load:
                        // the pdf.js worker ships with a .js name instead.
                        return name.endsWith(".mjs")
                            ? "assets/[name]-[hash].js"
                            : "assets/[name]-[hash][extname]";
                    },
                },
            },
        },
    };
});
