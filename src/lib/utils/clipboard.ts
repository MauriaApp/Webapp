/**
 * Copy to clipboard, with the WebView fallback the Capacitor shell needs.
 *
 * `navigator.clipboard` is unavailable or refuses to run inside an iOS/Android
 * WebView, and `document.execCommand("copy")` only works synchronously inside
 * the user gesture — hence the two paths and the `Promise<boolean>` result the
 * callers branch on to show a toast.
 */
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

export async function copyText(text: string): Promise<boolean> {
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
