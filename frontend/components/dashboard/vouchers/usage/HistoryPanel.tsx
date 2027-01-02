"use client";

// The original time and data of a voucher and everything that came after: each extension, renewal and top-up,
// with what of it was used, lost and is left.

import { dataText } from "@/lib/dataSize";
import { dateTimeText } from "@/lib/dates";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import Link from "@/components/shared/AppLink";
import { voucherUsageHref } from "@/components/dashboard/active-users/ActiveUserActionsMenu";
import { CountedCell, type Counted } from "./Counted";
import { duration } from "./time";

type Share = { given: number; used: number | null; lost: number | null; left: number };
export type HistoryRow = {
  kind: "original" | "extend" | "data" | "renew" | "bought" | "package"; auto?: boolean; at: number | null; by?: string; packageName?: string;
  from: number | null; to: number | null; before: number | null; time: Share | null; data: Share | null; hadSeconds?: number; hadBytes?: number;
  /** The voucher that was added, or the sale of this renewal. */
  code?: string; sale?: Counted | null;
};

const NAME: Record<HistoryRow["kind"], string> = { original: "Original", extend: "Extended", data: "Data added", renew: "Renewed", bought: "Bought more", package: "Package changed" };
export const changeName = (kind: HistoryRow["kind"], auto?: boolean) => (auto ? "Renewed by itself" : NAME[kind]);

function about(r: HistoryRow): string[] {
  const had = [r.hadSeconds ? duration(r.hadSeconds) : "", r.hadBytes ? dataText(r.hadBytes) : ""].filter(Boolean).join(" and ");
  return [
    r.at ? `${r.kind === "original" ? "Started " : ""}${dateTimeText(r.at)}${r.by ? `, by ${r.by}` : ""}` : "Not started yet",
    ...(r.kind === "package" && r.packageName ? [`Was ${r.packageName}`] : r.packageName ? [r.packageName] : []),
    ...(r.before !== null ? [r.before > 0 ? `${duration(r.before)} was still left` : "The time had ended"] : []),
    ...(had ? [`With ${had} added earlier, on a date that was not kept`] : []),
  ];
}

export function HistoryPanel({ rows, onChanged }: { rows: HistoryRow[]; onChanged: () => void }) {
  if (!rows.length) return null;
  const time = rows.some((r) => r.time), data = rows.some((r) => r.data), ends = rows.some((r) => r.to);
  const cell = (s: Share | null, key: keyof Share, text: (n: number) => string) => (!s ? "" : s[key] === null ? "Not recorded" : text(s[key]!));
  const sales = rows.some((r) => r.sale);
  const heads = [...(time ? ["Time given", "Used", "Lost", "Left"] : []), ...(ends ? ["Until"] : []), ...(data ? ["Data given", "Data used", "Data left"] : []), ...(sales ? ["In the revenue"] : [])];
  return (
    <article className="mb-6 overflow-hidden rounded-2xl border border-line bg-surface" data-testid="usage-history">
      <h3 className="flex items-center gap-1.5 border-b border-line px-5 py-4 text-lg font-bold text-ink">
        Original and extended time
        <InfoTip label="How this is counted">The original is what the voucher was sold with. Each time it was extended, renewed or topped up has its own line. Used is the time the customer was online, lost is the time that passed while they were not. What was used comes off the oldest first.</InfoTip>
      </h3>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm" style={{ minWidth: 240 + heads.length * 92 }}>
          <thead className="text-xs text-muted"><tr>{["What", ...heads].map((h, i) => <th key={h} className={`py-2.5 pr-4 font-semibold ${i ? "" : "pl-5"}`}>{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line-soft">
            {rows.map((r, i) => (
              <tr key={i} className="align-top text-ink-2" data-testid={`history-${r.kind}`}>
                <td className="py-3 pl-5 pr-4"><span className="font-bold text-ink">{r.kind === "bought" && r.code ? <>Added <Link href={voucherUsageHref(r.code)} className="font-mono hover:underline">{r.code}</Link></> : changeName(r.kind, r.auto)}</span>{about(r).map((line) => <span key={line} className="block text-xs text-muted">{line}</span>)}</td>
                {time && <>
                  <td className="whitespace-nowrap py-3 pr-4 font-semibold text-ink">{r.kind !== "original" && r.time ? "+" : ""}{cell(r.time, "given", duration)}</td>
                  <td className="whitespace-nowrap py-3 pr-4">{cell(r.time, "used", duration)}</td>
                  <td className="whitespace-nowrap py-3 pr-4">{cell(r.time, "lost", duration)}</td>
                  <td className="whitespace-nowrap py-3 pr-4">{cell(r.time, "left", duration)}</td>
                </>}
                {ends && <td className="whitespace-nowrap py-3 pr-4">{r.to ? dateTimeText(r.to) : ""}</td>}
                {data && <>
                  <td className="whitespace-nowrap py-3 pr-4 font-semibold text-ink">{r.kind !== "original" && r.data ? "+" : ""}{cell(r.data, "given", dataText)}</td>
                  <td className="whitespace-nowrap py-3 pr-4">{cell(r.data, "used", dataText)}</td>
                  <td className="whitespace-nowrap py-3 pr-4">{cell(r.data, "left", dataText)}</td>
                </>}
                {sales && <td className="py-3 pr-4">{r.sale && <CountedCell sale={r.sale} onChanged={onChanged} />}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}
