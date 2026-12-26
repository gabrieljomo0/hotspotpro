"use client";

import { useCallback, useEffect, useState } from "react";

/** Signal history from /api/reports/signal, asked again every half minute (or `everyMs`) while the page is looked at. */
export function useSignal<T>(query: string, everyMs = 30_000) {
  const [got, setGot] = useState<{ query: string; data: T | null; error: string | null } | null>(null);
  const [again, setAgain] = useState(0);
  const reload = useCallback(() => setAgain((n) => n + 1), []);
  useEffect(() => {
    let stop = false;
    const load = () =>
      fetch(`/api/reports/signal?${query}`, { cache: "no-store", credentials: "same-origin" })
        .then(async (r) => {
          const body = (await r.json().catch(() => ({}))) as T & { message?: string };
          if (!r.ok) throw new Error(body.message ?? "Could not load the signal.");
          if (!stop) setGot({ query, data: body, error: null });
        })
        // What is on the screen stays there when one try fails.
        .catch((e: Error) => { if (!stop) setGot((cur) => ({ query, data: cur?.query === query ? cur.data : null, error: e.message })); });
    void load();
    const id = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, everyMs);
    return () => { stop = true; window.clearInterval(id); };
  }, [query, everyMs, again]);
  return got?.query === query ? { data: got.data, error: got.error, reload } : { data: null, error: null, reload };
}
