"use client";

// Voucher details: how strong the phone's Wi-Fi was over time, and about how far away it was.

import { useState } from "react";
import { Ruler, Signal } from "lucide-react";
import { dateTimeText } from "@/lib/dates";
import { ChoiceSwitch } from "@/components/dashboard/shared/ChoiceSwitch";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { useRememberedChoice } from "@/components/dashboard/shared/useRememberedChoice";
import { SignalLine, type LinePoint } from "./SignalLine";
import { DistanceMap, Shares, zoneParts, type MapDot } from "./DistanceMap";
import { DISTANCE_TIP, DROP_TIP, MAP_TIP, STRENGTH, aboutText, awayText, dbmText, rangeText, strengthOf, timesText, VISIT_TIP, type Distance, type Visit, type Zone } from "./signalText";
import { ago } from "@/components/dashboard/routers/detail/routerUsageMath";
import { duration } from "@/components/dashboard/vouchers/usage/time";
import { useSignal } from "./useSignal";

type Phone = {
  mac: string;
  now: { signal: number; distance: Distance; at: number; from: string } | null;
  avg: number; best: number; worst: number; distance: Distance;
  zones: Record<Zone, number>;
  /** Times it fell off the Wi-Fi and was back within ten minutes. */
  drops: { t: number; seconds: number; signal: number }[];
  points: { t: number; avg: number; low: number; high: number; m: number; from: string }[];
};
export const SIGNAL_VIEWS = [{ key: "signal", label: "Signal", Icon: Signal }, { key: "distance", label: "Distance", Icon: Ruler }] as const;

export function SignalValue({ dbm }: { dbm: number }) {
  const s = STRENGTH[strengthOf(dbm)];
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s.color }} />{s.label} <span className="font-normal text-muted">{dbmText(dbm)}</span></span>;
}

export function Fact({ label, value, sub }: { label: React.ReactNode; value: React.ReactNode; sub?: string }) {
  return (
    <div className="min-w-0">
      <dt className="flex min-h-5 items-center gap-1 text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm font-bold text-ink">{value}</dd>
      {sub && <dd className="text-xs text-muted">{sub}</dd>}
    </div>
  );
}

/** The places one phone was at: its readings put together by distance, and where it is now. */
function placesOf(phone: Phone): MapDot[] {
  const by = new Map<string, { m: number; from: string; sum: number; n: number }>();
  for (const p of phone.points) {
    const m = p.m <= 10 ? Math.ceil(p.m / 2) * 2 : p.m <= 25 ? Math.ceil(p.m / 3) * 3 : p.m <= 100 ? Math.ceil(p.m / 10) * 10 : Math.ceil(p.m / 25) * 25;
    const b = by.get(`${m}|${p.from}`) ?? { m, from: p.from, sum: 0, n: 0 };
    b.sum += p.avg; b.n += 1;
    by.set(`${m}|${p.from}`, b);
  }
  const seen: MapDot[] = [...by].map(([id, b]) => ({ id, m: b.m, strength: strengthOf(b.sum / b.n), label: `About ${b.m} m from ${b.from}`, lines: [`${STRENGTH[strengthOf(b.sum / b.n)].label} signal, ${dbmText(b.sum / b.n)}`, `For about ${b.n < 12 ? `${b.n * 5} min` : `${Math.round((b.n * 5) / 60)} h`}`] }));
  const { now } = phone;
  return now ? [...seen, { id: "now", m: now.distance.about, strength: strengthOf(now.signal), label: "Now", lines: [`${aboutText(now.distance)} from ${now.from}`, `${STRENGTH[strengthOf(now.signal)].label} signal, ${dbmText(now.signal)}`], now: true }] : seen;
}

/** One sentence: near or far, and whether the connection held. */
function summary({ zones, drops }: Phone): string {
  const far = zones.far + zones.beyond, total = zones.near + zones.middle + far, most = Math.max(zones.near, zones.middle, far);
  const where = most * 2 <= total ? "This phone moved about: sometimes near, sometimes farther." : most === zones.near ? "Mostly near the access point." : most === zones.middle ? "Mostly at a middle distance." : "Mostly far from the access point.";
  return drops.length ? `${where} It lost the connection ${timesText(drops.length)}.` : where;
}

/** Connected through an access point that does not report signal: which one, how long, and that the distance is not known. */
function WhereItWas({ visits, at }: { visits: Visit[]; at: number }) {
  const sorted = [...visits].sort((a, b) => b.last - a.last), latest = sorted[0];
  return (
    <div className="grid gap-x-8 gap-y-5 lg:grid-cols-[340px_minmax(0,1fr)]" data-testid="voucher-where">
      <DistanceMap testId="voucher-map" center={latest.from} dots={sorted.filter((v) => v.from === latest.from).map((v) => ({ id: `${v.mac}|${v.router}`, m: null, strength: null, label: v.mac || "This phone", now: v.online, lines: [`Connected to ${v.from}`, `Online for ${duration(v.seconds)}`, "Distance not known"] }))} />
      <div className="min-w-0 space-y-5">
        <p className="text-base font-bold text-ink">{latest.online ? "Connected to" : "Was connected to"} {latest.from}.<span className="mt-1 block text-sm font-normal text-ink-2">No signal was recorded, so the distance is not known.</span></p>
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted"><tr>{["Connected to", "Phone", "Time online", "Last seen"].map((h) => <th key={h} className="py-1.5 pr-3 font-semibold">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line-soft">
            {sorted.map((v) => (
              <tr key={`${v.mac}|${v.router}|${v.ap}`} className="text-ink-2">
                <td className="py-2 pr-3 font-semibold text-ink">{v.from}{v.ap && <span className="block text-xs font-normal text-muted">{v.routerName}</span>}</td>
                <td className="pr-3 font-mono text-xs">{v.mac || "—"}</td><td className="pr-3">{duration(v.seconds)}</td><td>{v.online ? "Online" : ago(at - v.last)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function VoucherSignal({ code }: { code: string }) {
  const { data, error } = useSignal<{ phones: Phone[]; visits?: Visit[]; at?: number; keepDays: number }>(`code=${encodeURIComponent(code)}`);
  const [view, setView] = useRememberedChoice("hotspotpro:signal-view", ["signal", "distance"]);
  const [picked, setPicked] = useState<string | null>(null);
  const phones = data?.phones ?? [];
  const visits = data?.visits ?? [];
  const phone = phones.find((p) => p.mac === picked) ?? phones[0];
  const heard = [...new Set(phone?.points.map((p) => p.from))];
  const points: LinePoint[] = phone?.points.map(({ from, ...p }) => ({ ...p, note: `Heard by ${from}` })) ?? [];
  return (
    <article className="mb-6 rounded-2xl border border-line bg-surface" data-testid="voucher-signal">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
        <h3 className="inline-flex items-center gap-1.5 text-lg font-bold text-ink">
          Wi-Fi signal and distance
          <InfoTip label="About signal and distance">{DISTANCE_TIP} {MAP_TIP} {visits.length > 0 && VISIT_TIP} Kept for {data?.keepDays ?? 30} days.</InfoTip>
        </h3>
        {phone && <ChoiceSwitch label="What the line shows" value={view} options={SIGNAL_VIEWS} onPick={setView} testId="signal-view" />}
      </div>
      {!phone && visits.length > 0 ? <div className="px-5 py-4"><WhereItWas visits={visits} at={data?.at ?? 0} /></div> : !phone ? (
        <p className="px-5 py-6 text-sm text-muted" data-testid="signal-none">
          {error ?? (!data ? "Loading…" : "Nothing recorded for this voucher yet. Where the phone is connected shows here once the customer is online.")}
        </p>
      ) : (
        <div className="px-5 py-4">
          {phones.length > 1 && (
            <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Phone">
              {phones.map((p) => (
                <button key={p.mac} type="button" aria-pressed={p === phone} onClick={() => setPicked(p.mac)} className={`rounded-lg border px-2.5 py-1 font-mono text-xs ${p === phone ? "border-primary bg-tint text-ink" : "border-line text-muted hover:bg-soft"}`}>{p.mac}</button>
              ))}
            </div>
          )}
          <div className="mb-6 grid gap-x-8 gap-y-5 lg:grid-cols-[340px_minmax(0,1fr)]">
          <DistanceMap testId="voucher-map" dots={placesOf(phone)} center={heard.length === 1 ? heard[0] : "the access point it was on"} />
          <div className="min-w-0 space-y-6">
          <p className="text-base font-bold text-ink" data-testid="signal-summary">{summary(phone)}</p>
          <dl className="grid grid-cols-2 gap-4 xl:grid-cols-3" data-testid="signal-facts">
            <Fact label="Signal now" value={phone.now ? <SignalValue dbm={phone.now.signal} /> : "Not connected"} sub={phone.now ? `Heard by ${phone.now.from}` : undefined} />
            <Fact label={phone.now ? "Distance now" : "Usual distance"} value={aboutText((phone.now ?? phone).distance)} sub={`Likely ${rangeText((phone.now ?? phone).distance)}`} />
            <Fact label="Average" value={<SignalValue dbm={phone.avg} />} sub={phone.now ? aboutText(phone.distance) : undefined} />
            <Fact label="Strongest and weakest" value={`${dbmText(phone.best).replace(" dBm", "")} and ${dbmText(phone.worst)}`} />
            <Fact label={<>Lost connections <InfoTip label="About lost connections">{DROP_TIP}</InfoTip></>} value={timesText(phone.drops.length)} sub={phone.drops.length ? `Away ${awayText(phone.drops.reduce((n, d) => n + d.seconds, 0))} in all` : undefined} />
          </dl>
          <Shares testId="voucher-zones" title="How far it was, over the time it was online" unit="%" parts={zoneParts(phone.zones)} />
          {phone.drops.length > 0 && (
            <div data-testid="voucher-drops">
              <p className="mb-1.5 text-sm font-bold text-ink">When it lost the connection</p>
              <ul className="max-h-44 divide-y divide-line-soft overflow-y-auto text-sm">
                {[...phone.drops].reverse().map((d) => (
                  <li key={d.t} className="flex flex-wrap items-center gap-x-5 gap-y-0.5 py-1.5"><span className="text-ink">{dateTimeText(d.t)}</span><span className="text-ink-2">back after {awayText(d.seconds)}</span>{d.signal < 0 && <span className="inline-flex gap-1.5 text-ink-2">before: <SignalValue dbm={d.signal} /></span>}</li>
                ))}
              </ul>
            </div>
          )}
          </div>
          </div>
          <SignalLine points={points} view={view} step={5 * 60_000} testId="signal-line" />
        </div>
      )}
    </article>
  );
}
