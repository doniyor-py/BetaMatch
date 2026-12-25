import { useEffect, type RefObject } from "react";

/**
 * Keeps an element in place on the screen when the page above it grows, like the
 * board on a phone when a question comes in: a tap would land on the wrong face.
 * Browsers do this by themselves, but Safari only since version 27.
 */
export function useSteadyScroll(ref: RefObject<Element | null>) {
  useEffect(() => {
    if (!("ResizeObserver" in window) || CSS.supports("overflow-anchor", "auto")) return;
    let lastTop: number | null = null; // measured from the top of the page
    const observer = new ResizeObserver(() => {
      if (!ref.current) return;
      const top = ref.current.getBoundingClientRect().top + window.scrollY;
      const moved = lastTop === null ? 0 : top - lastTop;
      // Only for a player who has scrolled past it.
      if (moved !== 0 && top - moved < window.scrollY) {
        window.scrollBy({ top: moved, behavior: "instant" });
      }
      lastTop = top;
    });
    observer.observe(document.body);
    return () => observer.disconnect();
  }, [ref]);
}
