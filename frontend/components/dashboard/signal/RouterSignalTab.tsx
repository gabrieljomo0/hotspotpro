"use client";

// How strong and how far the customers are, all together and one by one: a router's Signal tab, and a batch page.

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChoiceSwitch } from "@/components/dashboard/shared/ChoiceSwitch";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { useRememberedChoice } from "@/components/dashboard/shared/useRememberedChoice";
import { voucherUsageHref } from "@/components/dashboard/active-users/ActiveUserActionsMenu";
import { ago } from "@/components/dashboard/routers/detail/routerUsageMath";
import { DistanceMap, Shares, zoneParts, type MapDot } from "./DistanceMap";
import { SignalLine } from "./SignalLine";
import { DISTANCE_TIP, DROP_TIP, MAP_TIP, STRENGTH, aboutText, dbmText, rangeText, strengthOf, timesText, type Distance, type Strength, type Zone } from "./signalText";
import { useSignal } from "./useSignal";
import { Fact, SIGNAL_VIEWS, SignalValue } from "./VoucherSignal";

type Place = { router: string; ap: string; from: string; phones: number; avg: number; zones: Record<Zone, number>; drops: number };
type Report = {
  at: number; phones: number; avg: number | null; distance: Distance | null; step: number;
  zones: Record<Zone, number>; strengths: Record<Strength, number>; drops: number; dropped: number;
  places: Place[];
  line: { t: number; avg: number; low: number; high: number; m: number; people: number }[];
  devices: { user: string; mac: string; avg: number; distance: Distance; now: number | null; lastSeen: number; router: string; ap: string; from: string; drops: number; minutes: number }[];
  /** One router only: whether it can tell at all. */
  reporting?: boolean; ownWifi?: boolean; accessPoints?: number; collecting?: boolean;
};
const FIRST = 15;
type Days = 1 | 7 | 30;

/** One sentence that answers "are they near or far?". */
function summary(r: Report): string {
  const { near, middle, far } = r.zones;
  const most = Math.max(near, middle, far);
  if (most * 2 <= r.phones) return "Customers are spread out: no single distance has most of them.";
  return most === near ? "Most customers are near." : most === middle ? "Most customers are at a middle distance." : "Most customers are far away. An access point closer to them would help.";
}

/** Where another access point would help most: the one with most far phones, when those are many. */
function advice(places: Place[]): string | null {
  const worst = [...places].sort((a, b) => b.zones.far - a.zones.far)[0];
  return worst && places.length > 1 && worst.zones.far > 1 && worst.zones.far * 3 >= worst.phones ? `Most of the far ones are on ${worst.from} (${worst.zones.far} of ${worst.phones}). Start there with another access point.` : null;
}

export function RouterSignalTab({ ip }: { ip: string }) {
  const [days, setDays] = useState<Days>(1);
  const got = useSignal<Report>(`router=${encodeURIComponent(ip)}&days=${days}`);
  const { data } = got;
  const why = !data ? null
    : !data.collecting ? "This router is not sending signal readings, because the Network Map is not on for this business."
    : !data.reporting ? "No signal in this period. The router has not reported in the last few minutes, so check that it is online."
    : !data.ownWifi && !data.accessPoints ? "This router has no Wi-Fi of its own, and none of its access points report signal. MikroTik access points can: add them from the Network Map tab. Other makes do not send it."
    : "No signal in this period. It starts when a customer is signed in on this router's Wi-Fi.";
  return <div className="space-y-6" data-testid="router-signal"><SignalReport {...got} why={why} days={days} onDays={setDays} more /></div>;
}

/** A whole batch: the map and the figures, with each phone and the line behind a click. */
export function BatchSignal({ batchId }: { batchId: string }) {
  const [days, setDays] = useState<Days>(7);
  const [more, setMore] = useState(false);
  // All the phones of a batch are much to read, so it is asked less often.
  const got = useSignal<Report>(`batch=${encodeURIComponent(batchId)}&days=${days}`, 5 * 60_000);
  return (
    <div className="mb-4 space-y-4" data-testid="batch-signal">
      <SignalReport {...got} why="No Wi-Fi signal recorded in this period. It is recorded while the customers are online on a MikroTik router's Wi-Fi, or on a MikroTik access point added to the network map." days={days} onDays={setDays} more={more} onMore={() => setMore((v) => !v)} />
    </div>
  );
}

function SignalReport({ data, error, why, days, onDays, more, onMore }: { data: Report | null; error: string | null; why: string | null; days: Days; onDays: (days: Days) => void; /** With the line and the list of phones. */ more: boolean; onMore?: () => void }) {
  const router = useRouter();
  const [view, setView] = useRememberedChoice("hotspotpro:signal-view", ["signal", "distance"]);
  const [all, setAll] = useState(false);
  const [place, setPlace] = useState<string | null>(null);
  const keyOf = (p: { router: string; ap: string }) => `${p.router}|${p.ap}`;
  const places = data?.places ?? [];
  const picked = places.find((p) => keyOf(p) === place);
  const inMiddle = picked ?? (places.length === 1 ? places[0] : null);
  const dots: MapDot[] = (data?.devices ?? []).filter((d) => !picked || keyOf(d) === place).map((d) => ({
    id: `${d.user}|${d.mac}`, m: d.distance.about, strength: strengthOf(d.avg), label: d.user, now: d.now !== null, href: voucherUsageHref(d.user),
    lines: [`${aboutText(d.distance)} from ${d.from}`, `${STRENGTH[strengthOf(d.avg)].label} signal, ${dbmText(d.avg)}`, ...(d.drops ? [`Lost connection ${timesText(d.drops)}`] : []), ...(d.now !== null ? ["Online now"] : [])],
  }));
  const tip = data?.phones ? advice(places) : null;
  const shown = all ? data?.devices ?? [] : (data?.devices ?? []).slice(0, FIRST);
  return (
    <>
      <article className="rounded-2xl border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
          <h2 className="inline-flex items-center gap-1.5 text-lg font-bold text-ink">Signal and distance <InfoTip label="About signal and distance">{DISTANCE_TIP} {MAP_TIP} Each phone counts once, by its average, from the access point it was on.</InfoTip></h2>
          <div className="flex rounded-lg bg-soft p-0.5" role="radiogroup" aria-label="Period">
            {([[1, "24 hours"], [7, "7 days"], [30, "30 days"]] as const).map(([d, label]) => (
              <button key={d} type="button" role="radio" aria-checked={days === d} data-testid={`signal-days-${d}`} onClick={() => onDays(d)} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${days === d ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}>{label}</button>
            ))}
          </div>
        </div>
        {!data || !data.phones || data.avg === null || !data.distance ? (
          <p className="px-5 py-5 text-sm text-muted" data-testid="router-signal-none">{(data ? why : error) ?? "Loading…"}</p>
        ) : (
          <div className="grid gap-x-8 gap-y-6 p-5 lg:grid-cols-[340px_minmax(0,1fr)]">
            <div>
              {places.length > 1 && (
                <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Access point" data-testid="signal-places">
                  {[null, ...places].map((p) => (
                    <button key={p ? keyOf(p) : "all"} type="button" aria-pressed={p ? p === picked : !picked} onClick={() => setPlace(p ? keyOf(p) : null)} className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${(p ? p === picked : !picked) ? "border-primary bg-tint text-ink" : "border-line text-muted hover:bg-soft"}`}>{p ? `${p.from} (${p.phones})` : "All"}</button>
                  ))}
                </div>
              )}
              <DistanceMap testId="signal-map" dots={dots} center={inMiddle?.from ?? "the access point each phone was on"} onOpen={(href) => router.push(href)} />
            </div>
            <div className="min-w-0 space-y-5">
              <p className="text-base font-bold text-ink" data-testid="signal-summary">{summary(data)}{tip && <span className="mt-1 block text-sm font-normal text-ink-2">{tip}</span>}</p>
              <dl className="grid grid-cols-2 gap-4 xl:grid-cols-4" data-testid="router-signal-facts">
                <Fact label="Phones" value={data.phones} />
                <Fact label="Average signal" value={<SignalValue dbm={data.avg} />} />
                <Fact label="Average distance" value={aboutText(data.distance)} sub={`Likely ${rangeText(data.distance)}`} />
                <Fact label={<>Lost connections <InfoTip label="About lost connections" align="right">{DROP_TIP}</InfoTip></>} value={timesText(data.drops)} sub={data.drops ? `on ${data.dropped} phone${data.dropped === 1 ? "" : "s"}` : undefined} />
              </dl>
              <Shares testId="signal-zones" title="How far they are" parts={zoneParts(data.zones)} />
              <Shares testId="signal-strengths" title="How strong their signal is" parts={(Object.keys(STRENGTH) as Strength[]).map((k) => ({ ...STRENGTH[k], count: data.strengths[k] }))} />
              {places.length > 1 && (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[440px] text-left text-sm" data-testid="signal-by-place">
                    <thead className="text-xs text-muted"><tr>{["Access point", "Phones", "Near", "Middle", "Far", "Average signal", "Lost"].map((h) => <th key={h} className="py-1.5 pr-3 font-semibold">{h}</th>)}</tr></thead>
                    <tbody className="divide-y divide-line-soft">
                      {places.map((p) => (
                        <tr key={keyOf(p)} className="text-ink-2"><td className="py-2 pr-3 font-semibold text-ink">{p.from}</td><td className="pr-3">{p.phones}</td><td className="pr-3">{p.zones.near}</td><td className="pr-3">{p.zones.middle}</td><td className="pr-3">{p.zones.far}</td><td className="pr-3"><SignalValue dbm={p.avg} /></td><td>{p.drops}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
        {onMore && !!data?.phones && <button type="button" data-testid="signal-more" aria-expanded={more} onClick={onMore} className="w-full border-t border-line px-5 py-2.5 text-sm font-semibold text-ink hover:bg-soft">{more ? "Show less" : "Show each phone and the signal over time"}</button>}
      </article>

      {more && !!data?.phones && (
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
              <table className="w-full min-w-[820px] text-left text-sm" data-testid="signal-phones">
                <thead className="text-xs text-muted"><tr>{["Voucher", "Phone", "Average signal", "Distance", "Lost connection", "Signal now", "Heard by", "Last seen"].map((h) => <th key={h} className="px-5 py-2.5 font-semibold">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-line-soft">
                  {shown.map((d) => (
                    <tr key={`${d.user}|${d.mac}`}>
                      <td className="px-5 py-2.5"><Link href={voucherUsageHref(d.user)} className="font-semibold text-ink underline-offset-2 hover:underline">{d.user}</Link></td>
                      <td className="px-5 py-2.5 font-mono text-xs text-ink-2">{d.mac}</td>
                      <td className="px-5 py-2.5 font-semibold text-ink"><SignalValue dbm={d.avg} /></td>
                      <td className="whitespace-nowrap px-5 py-2.5 text-ink">{aboutText(d.distance)} <span className="text-muted">({rangeText(d.distance)})</span></td>
                      <td className="px-5 py-2.5 text-ink-2">{d.drops ? timesText(d.drops) : "—"}</td>
                      <td className="px-5 py-2.5 text-ink-2">{d.now === null ? "—" : <SignalValue dbm={d.now} />}</td>
                      <td className="px-5 py-2.5 text-ink-2">{d.from}</td>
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
    </>
  );
}
