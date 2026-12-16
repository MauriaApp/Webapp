import * as React from "react";

// Tailwind's `lg` breakpoint (64rem). Kept in sync with the `lg:` classes: a
// phone is never wider than this, even in landscape, so anything gated on it
// is a PC-only layout change.
const DESKTOP_BREAKPOINT = 1024;

const QUERY = `(min-width: ${DESKTOP_BREAKPOINT}px)`;

/**
 * True when the viewport is at least `lg`. Read synchronously on the first
 * render so a PC doesn't flash the phone layout before the effect runs.
 */
export function useIsDesktop() {
    const [isDesktop, setIsDesktop] = React.useState(
        () => window.matchMedia(QUERY).matches
    );

    React.useEffect(() => {
        const mql = window.matchMedia(QUERY);
        const onChange = () => setIsDesktop(mql.matches);
        mql.addEventListener("change", onChange);
        setIsDesktop(mql.matches);
        return () => mql.removeEventListener("change", onChange);
    }, []);

    return isDesktop;
}
