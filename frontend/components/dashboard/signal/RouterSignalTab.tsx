"use client";

// One router's Signal tab: how strong and how far its customers are, all together and one by one.

import { useState } from "react";
import Link from "next/link";
import { ChoiceSwitch } from "@/components/dashboard/shared/ChoiceSwitch";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { useRememberedChoice } from "@/components/dashboard/shared/useRememberedChoice";
import { voucherUsageHref } from "@/components/dashboard/active-users/ActiveUserActionsMenu";
import { ago } from "@/components/dashboard/routers/detail/routerUsageMath";
import { SignalLine } from "./SignalLine";
import { DISTANCE_TIP, STRENGTH, aboutText, rangeText, type Distance, type Strength } from "./signalText";
import { useSignal } from "./useSignal";
import { SIGNAL_VIEWS, SignalValue } from "./VoucherSignal";

type Zone = "near" | "middle" | "far";
type Report = {
  at: number; phones: number; avg: number | null; distance: Distance | null; step: number; router: string;
  zones: Record<Zone, number>; strengths: Record<Strength, number>;
  heardBy: { ap: string; count: number }[];
  line: { t: number; avg: number; low: number; high: number; m: number; people: number }[];
  devices: { user: string; mac: string; avg: number; distance: Distance; now: number | null; lastSeen: number; ap: string; minutes: number }[];
  reporting: boolean; ownWifi: boolean; accessPoints: number; collecting: boolean;
};
const ZONES: { key: Zone; label: string; color: string }[] = [
  { key: "near", label: "Near (up to 10 m)", color: "#15803d" },
  { key: "middle", label: "Middle (11 to 25 m)", color: "#d97706" },
  { key: "far", label: "Far (over 25 m)", color: "#dc2626" },
];
const FIRST = 15;

function Shares({ title, parts, testId }: { title: string; parts: { label: string; color: string; count: number }[]; testId: string }) {
  const total = parts.reduce((n, p) => n + p.count, 0);
  return (
    <div className="px-5 py-4" data-testid={testId}>
      <p className="mb-3 text-sm font-bold text-ink">{title}</p>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-soft">
        {parts.map((p) => p.count > 0 && <div key={p.label} style={{ width: `${(p.count / total) * 100}%`, minWidth: 3, background: p.color }} />)}
      </div>
      <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
        {parts.map((p) => (
          <div key={p.label}>
            <dt className="flex items-center gap-1.5 text-xs text-muted"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: p.color }} />{p.label}</dt>
            <dd className="mt-0.5 text-sm font-bold text-ink">{p.count} <span className="font-normal text-muted">({total ? Math.round((p.count / total) * 100) : 0}%)</span></dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** One sentence that answers "are they near or far?". */
function summary(r: Report): string {
  const { near, middle, far } = r.zones;
  const most = Math.max(near, middle, far);
  if (most * 2 <= r.phones) return "Customers are spread out: no single distance has most of them.";
  return most === near ? "Most customers are near." : most === middle ? "Most customers are at a middle distance." : "Most customers are far away. An access point closer to them would help.";
}

export function RouterSignalTab({ ip }: { ip: string }) {
  const [days, setDays] = useState<1 | 7 | 30>(1);
  const [view, setView] = useRememberedChoice("hotspotpro:signal-view", ["signal", "distance"]);
  const [all, setAll] = useState(false);
  const { data, error } = useSignal<Report>(`router=${encodeURIComponent(ip)}&days=${days}`);
  const why = !data ? null
    : !data.collecting ? "This router is not sending signal readings, because the Network Map is not on for this business."
    : !data.reporting ? "No signal in this period. The router has not reported in the last few minutes, so check that it is online."
    : !data.ownWifi && !data.accessPoints ? "This router has no Wi-Fi of its own, and none of its access points report signal. MikroTik access points can: add them from the Network Map tab. Other makes do not send it."
    : "No signal in this period. It starts when a customer is signed in on this router's Wi-Fi.";
  const shown = all ? data?.devices ?? [] : (data?.devices ?? []).slice(0, FIRST);
  return (
    <div className="space-y-6" data-testid="router-signal">
      <article className="rounded-2xl border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
          <h2 className="inline-flex items-center gap-1.5 text-lg font-bold text-ink">Signal and distance <InfoTip label="About signal and distance">{DISTANCE_TIP} Each phone counts once, by its average. If a phone was on an access point, the distance is from that access point.</InfoTip></h2>
          <div className="flex rounded-lg bg-soft p-0.5" role="radiogroup" aria-label="Period">
            {([[1, "24 hours"], [7, "7 days"], [30, "30 days"]] as const).map(([d, label]) => (
              <button key={d} type="button" role="radio" aria-checked={days === d} data-testid={`signal-days-${d}`} onClick={() => setDays(d)} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${days === d ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}>{label}</button>
            ))}
          </div>
        </div>
        {!data || !data.phones || data.avg === null || !data.distance ? (
          <p className="px-5 py-6 text-sm text-muted" data-testid="router-signal-none">{why ?? error ?? "Loading…"}</p>
        ) : (
          <>
            <div className="flex flex-wrap items-baseline gap-x-8 gap-y-3 border-b border-line-soft px-5 py-4 text-sm" data-testid="router-signal-facts">
              <span className="text-muted">Phones <strong className="ml-1 text-ink">{data.phones}</strong></span>
              <span className="inline-flex gap-1.5 text-muted">Average signal <strong className="text-ink"><SignalValue dbm={data.avg} /></strong></span>
              <span className="text-muted">Average distance <strong className="ml-1 text-ink">{aboutText(data.distance)}</strong> (likely {rangeText(data.distance)})</span>
              <span className="font-semibold text-ink">{summary(data)}</span>
            </div>
            <div className="grid divide-line-soft max-lg:divide-y lg:grid-cols-2 lg:divide-x">
              <Shares testId="signal-zones" title="How far they are" parts={ZONES.map((z) => ({ ...z, count: data.zones[z.key] }))} />
              <Shares testId="signal-strengths" title="How strong their signal is" parts={(Object.keys(STRENGTH) as Strength[]).map((k) => ({ ...STRENGTH[k], count: data.strengths[k] }))} />
            </div>
          </>
        )}
      </article>

      {!!data?.phones && (
        <>
          <article className="rounded-2xl border border-line bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
              <h3 className="text-lg font-bold text-ink">Average of all phones over time</h3>
              <ChoiceSwitch label="What the line shows" value={view} options={SIGNAL_VIEWS} onPick={setView} testId="signal-view" />
            </div>
            <div className="px-5 py-4">
              <SignalLine points={data.line.map(({ people, ...p }) => ({ ...p, note: `${people} phone${people === 1 ? "" : "s"}` }))} view={view} step={data.step} testId="router-signal-line" />
            </div>
          </article>

          <article className="overflow-hidden rounded-2xl border border-line bg-surface">
            <h3 className="border-b border-line px-5 py-4 text-lg font-bold text-ink">Each phone, weakest first</h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm" data-testid="signal-phones">
                <thead className="text-xs text-muted"><tr>{["Voucher", "Phone", "Average signal", "Distance", "Signal now", "Heard by", "Last seen"].map((h) => <th key={h} className="px-5 py-2.5 font-semibold">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-line-soft">
                  {shown.map((d) => (
                    <tr key={`${d.user}|${d.mac}`}>
                      <td className="px-5 py-2.5"><Link href={voucherUsageHref(d.user)} className="font-semibold text-ink underline-offset-2 hover:underline">{d.user}</Link></td>
                      <td className="px-5 py-2.5 font-mono text-xs text-ink-2">{d.mac}</td>
                      <td className="px-5 py-2.5 font-semibold text-ink"><SignalValue dbm={d.avg} /></td>
                      <td className="whitespace-nowrap px-5 py-2.5 text-ink">{aboutText(d.distance)} <span className="text-muted">({rangeText(d.distance)})</span></td>
                      <td className="px-5 py-2.5 text-ink-2">{d.now === null ? "—" : <SignalValue dbm={d.now} />}</td>
                      <td className="px-5 py-2.5 text-ink-2">{d.ap || data.router}</td>
                      <td className="whitespace-nowrap px-5 py-2.5 text-muted">{d.now !== null ? "Online" : ago(data.at - d.lastSeen)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data.devices.length > FIRST && <button type="button" onClick={() => setAll((v) => !v)} className="w-full border-t border-line px-5 py-3 text-sm font-semibold text-ink hover:bg-soft">{all ? "Show fewer" : `Show all ${data.devices.length}`}</button>}
          </article>
        </>
      )}
    </div>
  );
}
