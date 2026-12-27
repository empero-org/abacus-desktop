// The parts of the window the system draws follow the palette too: the
// caption buttons on Windows and Linux, and what shows before the page does.

import { useEffect } from "react";
import { useAppearance } from "./appearance.js";
import { useColorSchemeChoice } from "./useColorScheme.js";

/** Mount once, at the root, after the scheme and the palette are applied. */
export function useWindowChrome(): void {
  const scheme = useColorSchemeChoice();
  const { palette, wallpaper } = useAppearance();
  useEffect(() => {
    const paint = window.abacus?.paintWindow;
    if (!paint) return;
    let frame = 0;
    // A frame later, when the new colours are on the document.
    const tell = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const style = getComputedStyle(document.documentElement);
        const token = (name: string) => style.getPropertyValue(name).trim();
        paint({
          background: token("--color-background"),
          symbols: token("--color-foreground-subtle"),
          clear: wallpaper !== null,
        });
      });
    };
    tell();
    const query = matchMedia("(prefers-color-scheme: dark)");
    query.addEventListener("change", tell);
    return () => {
      cancelAnimationFrame(frame);
      query.removeEventListener("change", tell);
    };
  }, [scheme, palette, wallpaper]);
}
