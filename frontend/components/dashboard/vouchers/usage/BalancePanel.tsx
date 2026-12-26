"use client";

// What the voucher gave and where it went: used, lost (could not be used) and left, for time and for data.

import { dataText } from "@/lib/dataSize";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { duration } from "./time";

export type Balance = {
  time: { kind: "clock" | "online"; given: number; used: number; lost: number; left: number } | null;
  data: { given: number | null; used: number; lost: number; left: number | null };
  online: number | null;
};

const USED = "#16a34a", LOST = "#ef4444";

export function BalanceRow({ name, given, used, lost, left, unknown = 0, note, text, usedLabel, lostLabel, tip, testId }: { /** Passed, but not known whether anyone was online. */ unknown?: number; note?: string; name: string; given: number; used: number; lost: number; left: number; text: (n: number) => string; usedLabel: string; lostLabel: string; tip: string; testId: string }) {
  const share = (n: number) => `${given > 0 ? Math.min(100, (n / given) * 100) : 0}%`;
  const parts = [
    { label: usedLabel, value: used, color: USED },
    { label: lostLabel, value: lost, color: LOST },
    ...(unknown > 0 ? [{ label: "Not recorded", value: unknown, color: "#eab308" }] : []),
    { label: "Left", value: left, color: "var(--color-faint)" },
  ];
  return (
    <div className="px-5 py-4" data-testid={testId}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="inline-flex items-center gap-1.5 font-bold text-ink">{name} <InfoTip label={`How ${name.toLowerCase()} is counted`}>{tip}</InfoTip></span>
        <span className="text-muted">Given <strong className="text-ink">{text(given)}</strong></span>
      </div>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-soft">
        {parts.slice(0, -1).map((p) => p.value > 0 && <div key={p.label} style={{ width: share(p.value), minWidth: 3, background: p.color }} />)}
      </div>
      <dl className={`mt-3 grid gap-3 ${unknown > 0 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`}>
        {parts.map((p) => (
          <div key={p.label}>
            <dt className="flex items-center gap-1.5 text-xs text-muted"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: p.color }} />{p.label}</dt>
            <dd className="mt-0.5 text-lg font-bold text-ink max-sm:text-base">{text(p.value)}</dd>
          </div>
        ))}
      </dl>
      {note && <p className="mt-2 text-xs text-muted">{note}</p>}
    </div>
  );
}

export function BalancePlain({ name, value, note, testId }: { name: string; value: string; note: string; testId: string }) {
  return (
    <div className="px-5 py-4" data-testid={testId}>
      <p className="text-sm font-bold text-ink">{name}</p>
      <p className="mt-2 text-lg font-bold text-ink">{value}</p>
      <p className="text-xs text-muted">{note}</p>
    </div>
  );
}

export function BalancePanel({ balance }: { balance: Balance }) {
  const { time, data, online } = balance;
  return (
    <article className="mb-6 rounded-2xl border border-line bg-surface" data-testid="usage-balance">
      <h3 className="border-b border-line px-5 py-4 text-lg font-bold text-ink">Used, lost and left</h3>
      <div className="grid divide-line-soft max-lg:divide-y lg:grid-cols-2 lg:divide-x">
        {!time ? (
          <BalancePlain testId="balance-time" name="Time" value={online === null ? "Not recorded" : `${duration(online)} online`} note="This voucher has no time limit, only data." />
        ) : online === null ? (
          <BalancePlain testId="balance-time" name="Time" value={time.left ? `${duration(time.left)} left` : "Ended"} note={`Given ${duration(time.given)}. When the customer was online was not recorded, so used and lost time are not known.`} />
        ) : (
          <BalanceRow
            testId="balance-time" name="Time" given={time.given} used={time.used} lost={time.lost} left={time.left} text={duration} usedLabel="Used (online)" lostLabel="Lost (offline)"
            tip={time.kind === "clock"
              ? "This voucher's clock runs from the first login, also while the customer is offline. Used is the time they were online. Lost is the time that passed while they were not. Used, lost and left add up to the time given."
              : "This voucher's clock runs only while the customer is online, so being offline costs nothing. Time is lost only if the voucher is ended before it is used."}
          />
        )}
        {data.given === null ? (
          <BalancePlain testId="balance-data" name="Data" value={`${dataText(data.used)} used`} note="This voucher has no data limit." />
        ) : (
          <BalanceRow
            testId="balance-data" name="Data" given={data.given} used={Math.min(data.used, data.given)} lost={data.lost} left={data.left ?? 0} text={dataText} usedLabel="Used" lostLabel="Lost (not used)"
            tip="Data is lost only when the voucher ends before the customer has used it all."
          />
        )}
      </div>
    </article>
  );
}
