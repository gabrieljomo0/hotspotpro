"use client";

// One bar for each hour (or each day, for longer vouchers): time online, or data used. Tap a bar for its sites.

import { useMemo, useState } from "react";
import { Clock, Database } from "lucide-react";
import { dataText } from "@/lib/dataSize";
import { ChoiceSwitch } from "@/components/dashboard/shared/ChoiceSwitch";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { useRememberedChoice } from "@/components/dashboard/shared/useRememberedChoice";
import { duration } from "./time";

type Stretch = { on: string; off: string | null; lastSeen: string; online: boolean; bytes: number | null };
type SiteHour = { site: string; hour: string; bytes: number; minutes: number };
const HOUR = 3_600_000;
const VIEWS = [{ key: "time", label: "Time", Icon: Clock }, { key: "data", label: "Data", Icon: Database }] as const;

/** The start of the hour or day a moment is in, and of the next one (days are not always 24 hours). */
const startOf = (t: number, daily: boolean) => { const d = new Date(t); if (daily) d.setHours(0, 0, 0, 0); else d.setMinutes(0, 0, 0); return d.getTime(); };
const after = (t: number, daily: boolean) => { if (!daily) return t + HOUR; const d = new Date(t); d.setDate(d.getDate() + 1); return d.getTime(); };

export function UsageChart({ stretches, siteHours, now }: { stretches: Stretch[]; siteHours: SiteHour[]; now: number }) {
  const [view, setView] = useRememberedChoice("hotspotpro:voucher-chart", ["time", "data"]);
  const [picked, setPicked] = useState<number | null>(null);
  const { bars, daily } = useMemo(() => {
    const spans = stretches.map((s) => ({ from: Date.parse(s.on), to: Math.max(Date.parse(s.on) + 1000, s.online ? now : Date.parse(s.off ?? s.lastSeen)), bytes: s.bytes ?? 0 }));
    if (!spans.length) return { bars: [], daily: false };
    const first = Math.min(...spans.map((s) => s.from)), last = Math.max(...spans.map((s) => s.to));
    const byDay = last - first > 48 * HOUR;
    const out: { at: number; end: number; seconds: number; bytes: number }[] = [];
    for (let t = startOf(first, byDay); t < last; t = after(t, byDay)) out.push({ at: t, end: after(t, byDay), seconds: 0, bytes: 0 });
    for (const b of out) {
      // Two phones at the same moment are one customer online.
      const inside = spans.map((s) => ({ from: Math.max(s.from, b.at), to: Math.min(s.to, b.end), s })).filter((x) => x.to > x.from).sort((x, y) => x.from - y.from);
      let reach = b.at;
      for (const x of inside) {
        b.seconds += Math.max(0, x.to - Math.max(x.from, reach)) / 1000;
        reach = Math.max(reach, x.to);
        b.bytes += x.s.bytes * ((x.to - x.from) / (x.s.to - x.s.from));
      }
    }
    return { bars: out.slice(-62), daily: byDay };
  }, [stretches, now]);

  const value = (b: { seconds: number; bytes: number }) => (view === "time" ? b.seconds : b.bytes);
  const text = (n: number) => (view === "time" ? duration(n) : dataText(n));
  const label = (t: number) => new Date(t).toLocaleString("en-GB", daily ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const max = Math.max(1, ...bars.map(value));
  const bar = picked === null ? undefined : bars.find((b) => b.at === picked);
  const sites = useMemo(() => {
    if (!bar) return [];
    const by = new Map<string, { bytes: number; minutes: number }>();
    for (const r of siteHours) {
      const t = Date.parse(r.hour);
      if (t < bar.at || t >= bar.end) continue;
      const cur = by.get(r.site) ?? { bytes: 0, minutes: 0 };
      by.set(r.site, { bytes: cur.bytes + r.bytes, minutes: cur.minutes + r.minutes });
    }
    return [...by].sort((x, y) => y[1].bytes - x[1].bytes).slice(0, 12);
  }, [bar, siteHours]);
  const noData = view === "data" && stretches.length > 0 && stretches.every((s) => s.bytes === null);

  return (
    <article className="mb-6 rounded-2xl border border-line bg-surface" data-testid="usage-chart">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
        <h3 className="inline-flex items-center gap-1.5 text-lg font-bold text-ink">
          Usage by {daily ? "day" : "hour"}
          <InfoTip label="About this chart">Time is how long the customer was online in each {daily ? "day" : "hour"}. Data is known for each sign-in as a whole, so it is spread evenly over the time of that sign-in.</InfoTip>
        </h3>
        <ChoiceSwitch label="What the bars show" value={view} options={VIEWS} onPick={setView} testId="usage-chart" />
      </div>
      {bars.length === 0 || noData ? (
        <p className="px-5 py-8 text-sm text-muted">{noData ? "This router did not report how much data was used." : "This voucher has not been online yet."}</p>
      ) : (
        <div className="px-5 py-4">
          <div className="mb-2 flex min-h-5 justify-between gap-3 text-sm">
            <span className="text-ink-2">{bar ? <><strong className="text-ink">{label(bar.at)}</strong>: {duration(bar.seconds)} online · {dataText(bar.bytes)}</> : <span className="text-faint">Tap a bar to see it.</span>}</span>
            <span className="shrink-0 text-xs text-faint">Highest {text(max)}</span>
          </div>
          <div style={{ maxWidth: bars.length * 80 }}>
          <div className="flex h-44 items-end gap-0.5 border-b border-line">
            {bars.map((b) => (
              <button key={b.at} type="button" aria-label={`${label(b.at)}: ${text(value(b))}`} aria-pressed={picked === b.at} title={`${label(b.at)}: ${text(value(b))}`} onMouseEnter={() => setPicked(b.at)} onFocus={() => setPicked(b.at)} onClick={() => setPicked(b.at)} className="flex h-full flex-1 items-end">
                {value(b) > 0 && <span className={`block w-full rounded-t ${picked === b.at ? "bg-ink" : "bg-primary"}`} style={{ height: `${Math.max(2, (value(b) / max) * 100)}%` }} />}
              </button>
            ))}
          </div>
          <div className="mt-1 flex justify-between whitespace-nowrap text-[11px] text-faint"><span>{label(bars[0].at)}</span>{bars.length > 2 && <span>{label(bars[bars.length - 1].at)}</span>}</div>
          </div>
          {sites.length > 0 && (
            <div className="mt-3 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3" data-testid="hour-sites">
              {sites.map(([site, s]) => (
                <div key={site} className="flex items-baseline justify-between gap-3 border-b border-line-soft py-1.5 text-sm"><span className="truncate text-ink">{site}</span><span className="shrink-0 text-ink-2">{dataText(s.bytes)}</span></div>
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
