"use client";

// Voucher details: how strong the phone's Wi-Fi was over time, and about how far away it was.

import { useState } from "react";
import { Ruler, Signal } from "lucide-react";
import { ChoiceSwitch } from "@/components/dashboard/shared/ChoiceSwitch";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { useRememberedChoice } from "@/components/dashboard/shared/useRememberedChoice";
import { SignalLine, type LinePoint } from "./SignalLine";
import { DISTANCE_TIP, STRENGTH, aboutText, dbmText, rangeText, strengthOf, type Distance } from "./signalText";
import { useSignal } from "./useSignal";

type Phone = {
  mac: string;
  now: { signal: number; distance: Distance; at: number; from: string } | null;
  avg: number; best: number; worst: number; distance: Distance;
  points: { t: number; avg: number; low: number; high: number; m: number; from: string }[];
};
export const SIGNAL_VIEWS = [{ key: "signal", label: "Signal", Icon: Signal }, { key: "distance", label: "Distance", Icon: Ruler }] as const;

export function SignalValue({ dbm }: { dbm: number }) {
  const s = STRENGTH[strengthOf(dbm)];
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s.color }} />{s.label} <span className="font-normal text-muted">{dbmText(dbm)}</span></span>;
}

function Fact({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm font-bold text-ink">{value}</dd>
      {sub && <dd className="text-xs text-muted">{sub}</dd>}
    </div>
  );
}

export function VoucherSignal({ code }: { code: string }) {
  const { data, error } = useSignal<{ phones: Phone[]; keepDays: number }>(`code=${encodeURIComponent(code)}`);
  const [view, setView] = useRememberedChoice("hotspotpro:signal-view", ["signal", "distance"]);
  const [picked, setPicked] = useState<string | null>(null);
  const phones = data?.phones ?? [];
  const phone = phones.find((p) => p.mac === picked) ?? phones[0];
  const points: LinePoint[] = phone?.points.map(({ from, ...p }) => ({ ...p, note: `Heard by ${from}` })) ?? [];
  return (
    <article className="mb-6 rounded-2xl border border-line bg-surface" data-testid="voucher-signal">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
        <h3 className="inline-flex items-center gap-1.5 text-lg font-bold text-ink">
          Wi-Fi signal and distance
          <InfoTip label="About signal and distance">{DISTANCE_TIP} Kept for {data?.keepDays ?? 30} days.</InfoTip>
        </h3>
        {phone && <ChoiceSwitch label="What the line shows" value={view} options={SIGNAL_VIEWS} onPick={setView} testId="signal-view" />}
      </div>
      {!phone ? (
        <p className="px-5 py-6 text-sm text-muted" data-testid="signal-none">
          {error ?? (!data ? "Loading…" : "No signal recorded for this voucher. It is recorded while the customer is online on the Wi-Fi of a MikroTik router, or of a MikroTik access point added to the network map. Other access points do not report it.")}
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
          <dl className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4" data-testid="signal-facts">
            <Fact label="Signal now" value={phone.now ? <SignalValue dbm={phone.now.signal} /> : "Not connected"} sub={phone.now ? `Heard by ${phone.now.from}` : undefined} />
            <Fact label={phone.now ? "Distance now" : "Usual distance"} value={aboutText((phone.now ?? phone).distance)} sub={`Likely ${rangeText((phone.now ?? phone).distance)}`} />
            <Fact label="Average" value={<SignalValue dbm={phone.avg} />} sub={phone.now ? aboutText(phone.distance) : undefined} />
            <Fact label="Strongest and weakest" value={`${dbmText(phone.best).replace(" dBm", "")} and ${dbmText(phone.worst)}`} />
          </dl>
          <SignalLine points={points} view={view} step={5 * 60_000} testId="signal-line" />
        </div>
      )}
    </article>
  );
}
