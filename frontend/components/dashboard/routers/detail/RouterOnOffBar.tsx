"use client";

// A day of the router's on/off history as one horizontal bar: green while it was checking in,
// red while it was silent (no check-in for 45s or more), grey before HotspotPro knew it.
// Exact times come from the server's outage log; hours from before that log existed use the
// hourly check-in record (an hour with no check-in at all counts as off).

import { useEffect, useMemo, useState } from "react";

import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";

const SILENT_MS = 45_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const SLOTS = 288; // 5-minute slots in a day

type State = "on" | "off" | "none";
type Period = { from: number; to: number };

type RouterHistory = RouterInfo & {
  outageLog?: { from: string; to: string }[];
  outageLogSinceMs?: number;
  lastBeatMs?: number;
};

const COLOR: Record<State, string> = { on: "bg-emerald-500", off: "bg-red-500", none: "bg-[#e6e6e6]" };

function fmtTime(ms: number) {
  return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function fmtDate(ms: number) {
  return new Date(ms).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
}

function fmtLength(ms: number) {
  const m = Math.max(1, Math.round(ms / 60000));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}

/** Every off period known for this router, oldest first. */
function offPeriods(router: RouterHistory, now: number): Period[] {
  const out: Period[] = [];
  const since = router.outageLogSinceMs ?? now;
  // Before the exact log: whole hours with no check-in, after the first hour ever seen.
  const hours = (router.seenHours ?? []).map((h) => Date.parse(`${h}:00:00Z`)).filter(Number.isFinite).sort((a, b) => a - b);
  if (hours.length > 0) {
    const seen = new Set(hours);
    for (let t = hours[0]; t + HOUR <= since; t += HOUR) {
      if (!seen.has(t)) {
        const last = out[out.length - 1];
        if (last && last.to === t) last.to = t + HOUR;
        else out.push({ from: t, to: t + HOUR });
      }
    }
  }
  for (const o of router.outageLog ?? []) {
    const from = Date.parse(o.from);
    const to = Date.parse(o.to);
    if (Number.isFinite(from) && Number.isFinite(to) && to > from) out.push({ from, to });
  }
  // Silent right now.
  if (router.lastBeatMs && now - router.lastBeatMs > SILENT_MS) out.push({ from: router.lastBeatMs, to: now });
  return out.sort((a, b) => a.from - b.from);
}

/** When HotspotPro first heard from this router (start of the grey part). */
function knownFrom(router: RouterHistory, now: number) {
  const first = (router.seenHours ?? []).map((h) => Date.parse(`${h}:00:00Z`)).filter(Number.isFinite).sort((a, b) => a - b)[0];
  return first ?? router.outageLogSinceMs ?? now;
}

export function RouterOnOffBar({ router }: { router: RouterInfo }) {
  const r = router as RouterHistory;
  // 0 = the last 24 hours; 1..7 = that many calendar days back.
  const [dayBack, setDayBack] = useState(0);
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 30_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, []);

  const view = useMemo(() => {
    if (!now) return null;
    let start: number;
    let end: number;
    if (dayBack === 0) {
      end = now;
      start = now - DAY;
    } else {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      start = d.getTime() - dayBack * DAY;
      end = start + DAY;
    }
    const known = knownFrom(r, now);
    const offs = offPeriods(r, now);
    const inWindow = offs
      .filter((o) => o.to > start && o.from < end)
      .map((o) => ({ from: Math.max(o.from, start), to: Math.min(o.to, end) }));
    const slot = (end - start) / SLOTS;
    const states: State[] = Array.from({ length: SLOTS }, (_, i) => {
      const a = start + i * slot;
      const b = a + slot;
      if (b <= known || a >= now) return "none";
      return inWindow.some((o) => o.from < b && o.to > a) ? "off" : "on";
    });
    // Merge neighbouring slots of the same state into segments.
    const segments: { state: State; from: number; to: number }[] = [];
    states.forEach((state, i) => {
      const a = start + i * slot;
      const last = segments[segments.length - 1];
      if (last && last.state === state) last.to = a + slot;
      else segments.push({ state, from: a, to: a + slot });
    });
    const tracked = segments.filter((s) => s.state !== "none").reduce((n, s) => n + (s.to - s.from), 0);
    const offMs = inWindow.reduce((n, o) => n + (o.to - o.from), 0);
    const onPct = tracked > 0 ? Math.max(0, Math.min(100, Math.round((100 * (tracked - offMs)) / tracked))) : null;
    return { start, end, segments, offs: inWindow.reverse(), onPct, offMs };
  }, [now, dayBack, r]);

  if (!view) return null;
  const silentNow = !!r.lastBeatMs && now - r.lastBeatMs > SILENT_MS;

  return (
    <div data-testid="router-onoff-bar" className="rounded-xl border border-[#f4f4f4] p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-bold text-[#1a1a1a]">On / off history</p>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${silentNow ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"}`}>
          {silentNow ? "Off now" : "On now"}
        </span>
        <span className="ml-auto flex flex-wrap gap-1">
          {Array.from({ length: 8 }, (_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setDayBack(i)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${dayBack === i ? "bg-[#1a1a1a] text-white" : "bg-[#f4f4f4] text-[#525252] hover:bg-[#e6e6e6]"}`}
            >
              {i === 0 ? "Last 24 h" : i === 1 ? "Yesterday" : fmtDate(new Date(now).setHours(0, 0, 0, 0) - i * DAY)}
            </button>
          ))}
        </span>
      </div>

      <div className="mt-3 flex h-6 w-full overflow-hidden rounded-md" role="img" aria-label="Router on and off over the day">
        {view.segments.map((s) => (
          <div
            key={s.from}
            className={COLOR[s.state]}
            style={{ width: `${((s.to - s.from) / (view.end - view.start)) * 100}%` }}
            title={`${s.state === "on" ? "On" : s.state === "off" ? "Off" : "No data"}: ${fmtTime(s.from)} – ${fmtTime(s.to)}`}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-[#a3a3a3]">
        {[0, 6, 12, 18, 24].map((h) => (
          <span key={h}>{fmtTime(view.start + h * HOUR)}</span>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-4 text-xs text-[#525252]">
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />On</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-red-500" />Off</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#e6e6e6]" />No data</span>
        <span className="ml-auto font-semibold">
          {view.onPct === null ? "No data for this day" : `On ${view.onPct}% · off ${view.offs.length} time${view.offs.length === 1 ? "" : "s"} (${fmtLength(view.offMs)})`}
        </span>
      </div>

      {view.offs.length > 0 && (
        <ul data-testid="router-off-periods" className="mt-3 divide-y divide-[#f4f4f4] text-xs">
          {view.offs.map((o) => (
            <li key={o.from} className="flex flex-wrap justify-between gap-2 py-1.5">
              <span className="font-semibold text-red-700">Off</span>
              <span className="text-[#525252]">
                {fmtDate(o.from)} · {fmtTime(o.from)} – {o.to >= now - 1000 ? "now" : fmtTime(o.to)}
              </span>
              <span className="text-[#737373]">{fmtLength(o.to - o.from)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
