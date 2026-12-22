import { useEffect, useState, type RefObject } from "react";

/** Whether enough of an element is on screen to be read. */
export function useInView(ref: RefObject<Element | null>): boolean {
  const [inView, setInView] = useState(true);

  useEffect(() => {
    if (!ref.current || !("IntersectionObserver" in window)) return;
    // The margin cuts 90px off the top of the screen: with only its last line
    // still visible, an element counts as gone.
    const observer = new IntersectionObserver(
      (entries) => setInView(entries[entries.length - 1].isIntersecting),
      { rootMargin: "-90px 0px 0px" },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);

  return inView;
}
