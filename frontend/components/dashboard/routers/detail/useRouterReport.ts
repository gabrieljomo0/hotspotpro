"use client";

// One router's report (sales, logins, router events) from /api/routers/report, refreshed now and then.
import { useEffect, useState } from "react";
import type { Report } from "./ReportsTab";

export function useRouterReport(routerIp: string, intervalMs = 30000) {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let stop = false;
    const load = () =>
      fetch(`/api/routers/report?ip=${encodeURIComponent(routerIp)}`, { cache: "no-store", credentials: "same-origin" })
        .then(async (r) => {
          if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { message?: string }).message ?? "Could not load the report.");
          return r.json() as Promise<Report>;
        })
        .then((body) => {
          if (!stop) { setReport(body); setError(null); }
        })
        .catch((e: Error) => {
          if (!stop) setError(e.message);
        });
    load();
    const id = window.setInterval(load, intervalMs);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, [routerIp, intervalMs]);
  return { report, error };
}

