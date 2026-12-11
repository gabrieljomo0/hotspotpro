"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RouterUsage } from "./routerUsageTypes";

/** Polls /api/routers/usage for one router. `act` runs a button action (sample traffic, link a source) and shows the result straight away. */
/** The query part for an optional period (top users, packages and sessions follow it; the last 30 days otherwise). */
export function usageWindowQuery(window?: { from: number; to: number } | null) {
  if (!window) return "";
  return `&from=${Math.max(0, Math.floor(window.from))}${Number.isFinite(window.to) ? `&to=${Math.floor(window.to)}` : ""}`;
}

export function useRouterUsage(routerIp: string, intervalMs = 5000, span?: { from: number; to: number } | null) {
  const query = usageWindowQuery(span);
  const [data, setData] = useState<RouterUsage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/routers/usage?ip=${encodeURIComponent(routerIp)}${query}`, { cache: "no-store", credentials: "same-origin" });
      if (response.status === 401) throw new Error("Please sign in again to see usage.");
      if (!response.ok) throw new Error("Could not load usage from the server.");
      const next = (await response.json()) as RouterUsage;
      if (alive.current) { setData(next); setError(null); }
    } catch (e) {
      if (alive.current) setError((e as Error).message || "Could not reach the server.");
    }
  }, [routerIp, query]);

  useEffect(() => {
    alive.current = true;
    const first = window.setTimeout(() => void load(), 0);
    const id = window.setInterval(() => { if (!document.hidden) void load(); }, intervalMs);
    return () => { alive.current = false; window.clearTimeout(first); window.clearInterval(id); };
  }, [load, intervalMs]);

  const act = useCallback(async (body: { action: "simulate" | "clear-test" | "link"; key?: string }) => {
    setBusy(true);
    try {
      const response = await fetch(`/api/routers/usage?ip=${encodeURIComponent(routerIp)}${query}`, {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const json = (await response.json().catch(() => ({}))) as RouterUsage & { message?: string };
      if (!response.ok) throw new Error(json.message || "That did not work.");
      if (alive.current) { setData(json); setError(null); }
    } catch (e) {
      if (alive.current) setError((e as Error).message);
    } finally {
      if (alive.current) setBusy(false);
    }
  }, [routerIp, query]);

  return { data, error, busy, act, reload: load };
}
