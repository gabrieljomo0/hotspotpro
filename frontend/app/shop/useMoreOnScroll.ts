"use client";

import { useEffect, useRef, useState } from "react";

/** How many items to show: another `step` each time the end of the list comes near the screen, up to `total`. */
export function useMoreOnScroll(total: number, step: number) {
  const [limit, setLimit] = useState(step);
  const end = useRef<HTMLDivElement>(null);
  const more = limit < total;
  useEffect(() => {
    const mark = end.current;
    if (!mark || !more) return;
    // Watched again after every step, so a tall screen keeps filling until it is full.
    const watch = new IntersectionObserver((seen) => { if (seen.some((s) => s.isIntersecting)) setLimit((n) => n + step); }, { rootMargin: "300px 0px" });
    watch.observe(mark);
    return () => watch.disconnect();
  }, [more, limit, step]);
  return { limit, more, end, restart: () => setLimit(step) };
}
