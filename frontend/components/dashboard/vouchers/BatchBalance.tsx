"use client";

// Used, lost and left for whole batches: one batch on its own page, and every active batch together on the
// Vouchers page, where one of them can be picked. The same sums as one voucher's own panel, added up.

import Link from "@/components/shared/AppLink";
import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { dataText } from "@/lib/dataSize";
import { useRememberedChoice } from "@/components/dashboard/shared/useRememberedChoice";
import { usePortal } from "@/components/shared/portalView";
import { BalancePlain, BalanceRow } from "./usage/BalancePanel";
import { duration } from "./usage/time";

type Amount = { given: number; used: number; lost: number; left: number; unused: number; unknown: number; vouchers: number };
type Sums = {
  vouchers: number; unused: number; inUse: number; finished: number; skipped: number;
  time: Amount; data: Amount; openData: { used: number; vouchers: number }; openTime: { online: number; vouchers: number };
};
export type BatchBalanceRow = Sums & { id: string; reference: string; packageName: string; createdAtMs: number | null };

type Row = BatchBalanceRow;

/** From two hours on in whole hours: "7,200 h". */
export const hoursText = (seconds: number) => (seconds < 7200 ? duration(seconds) : `${Math.round(seconds / 3600).toLocaleString("en-US")} h`);
const plural = (n: number, what = "voucher") => `${n.toLocaleString("en-US")} ${what}${n === 1 ? "" : what.endsWith("batch") ? "es" : "s"}`;

function useBalances(query: string) {
  const [got, setGot] = useState<{ query: string; rows: Row[] | null; error: boolean } | null>(null);
  useEffect(() => {
    let stop = false;
    const load = () =>
      fetch(`/api/reports/batch-balance${query}`, { cache: "no-store", credentials: "same-origin" })
        .then(async (r) => { if (!r.ok) throw new Error(); return ((await r.json()) as { batches: Row[] }).batches; })
        .then((rows) => { if (!stop) setGot({ query, rows, error: false }); })
        // What is on the screen stays there when one try fails.
        .catch(() => { if (!stop) setGot((cur) => (cur?.query === query && cur.rows ? cur : { query, rows: null, error: true })); });
    void load();
    const id = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 60_000);
    return () => { stop = true; window.clearInterval(id); };
  }, [query]);
  return got?.query === query ? got : { rows: null, error: false };
}

function add(rows: Sums[]): Sums {
  const amount = (of: (r: Sums) => Amount): Amount => rows.map(of).reduce((a, b) => ({ given: a.given + b.given, used: a.used + b.used, lost: a.lost + b.lost, left: a.left + b.left, unused: a.unused + b.unused, unknown: a.unknown + b.unknown, vouchers: a.vouchers + b.vouchers }));
  const n = (of: (r: Sums) => number) => rows.reduce((sum, r) => sum + of(r), 0);
  return {
    vouchers: n((r) => r.vouchers), unused: n((r) => r.unused), inUse: n((r) => r.inUse), finished: n((r) => r.finished), skipped: n((r) => r.skipped),
    time: amount((r) => r.time), data: amount((r) => r.data),
    openData: { used: n((r) => r.openData.used), vouchers: n((r) => r.openData.vouchers) }, openTime: { online: n((r) => r.openTime.online), vouchers: n((r) => r.openTime.vouchers) },
  };
}

/** How much of what is left is in vouchers nobody has used, and what the figures do not include. */
const noteOf = (a: Amount, text: (n: number) => string, others: string) => [a.unused > 0 && a.unused === a.left ? "All of what is left is in vouchers not used yet." : a.unused > 0 && `${text(a.unused)} of what is left is in vouchers not used yet.`, others].filter(Boolean).join(" ") || undefined;

function Figures({ sums }: { sums: Sums }) {
  const { time, data, openData, openTime } = sums;
  return (
    <>
      <div className="grid divide-line-soft max-lg:divide-y lg:grid-cols-2 lg:divide-x">
        {time.vouchers ? (
          <BalanceRow
            testId="batch-balance-time" name="Time" given={time.given} used={time.used} lost={time.lost} left={time.left} unknown={time.unknown} text={hoursText} usedLabel="Used (online)" lostLabel="Lost (offline)"
            note={noteOf(time, hoursText, openTime.vouchers ? `Not counted: ${plural(openTime.vouchers)} without a time limit.` : "")}
            tip="Given is the time of every voucher added up, as if all of them are used. Used is the time customers were online. Lost is time that ran while they were offline, or that was not used before the voucher ended. Not recorded is time that passed on older vouchers, before the system kept when customers were online. Left is what can still be used."
          />
        ) : <BalancePlain testId="batch-balance-time" name="Time" value={`${hoursText(openTime.online)} online`} note="These vouchers have no time limit, only data." />}
        {data.vouchers ? (
          <BalanceRow
            testId="batch-balance-data" name="Data" given={data.given} used={data.used} lost={data.lost} left={data.left} text={dataText} usedLabel="Used" lostLabel="Lost (not used)"
            note={noteOf(data, dataText, openData.vouchers ? `Not counted: ${plural(openData.vouchers)} without a data limit (${dataText(openData.used)} used).` : "")}
            tip="Given is the data of every voucher added up, as if all of them are used. Data is lost only when a voucher ends before its data is used. Left is what can still be used."
          />
        ) : <BalancePlain testId="batch-balance-data" name="Data" value={`${dataText(openData.used)} used`} note="These vouchers have no data limit." />}
      </div>
      {sums.skipped > 0 && <p className="border-t border-line-soft px-5 py-2.5 text-xs text-muted">{plural(sums.skipped)} not counted, because the package was deleted.</p>}
    </>
  );
}

export function BatchBalancePanel({ batchId }: { batchId: string }) {
  const { rows } = useBalances(`?batch=${encodeURIComponent(batchId)}`);
  const row = rows?.[0];
  if (!row || row.skipped === row.vouchers) return null;
  return (
    <article className="mb-4 rounded-2xl border border-line bg-surface" data-testid="batch-balance">
      <h2 className="border-b border-line px-5 py-3 text-lg font-bold text-ink">Used, lost and left <span className="ml-1 text-sm font-normal text-muted">all {plural(row.vouchers)} together</span></h2>
      <Figures sums={row} />
    </article>
  );
}

/** Every batch that still has a voucher to use, together or one at a time. */
export function ActiveBatchesBalance({ side, agentId = "" }: { side: "business" | "agents"; agentId?: string }) {
  const portal = usePortal();
  const { rows } = useBalances(portal ? `?side=agents&agent=${encodeURIComponent(portal.agent.id)}` : `?side=${side}${agentId ? `&agent=${encodeURIComponent(agentId)}` : ""}`);
  const [picked, setPicked] = useState("");
  const [open, setOpen] = useRememberedChoice("hotspotpro:batch-balance", ["open", "closed"]);
  const [list, setList] = useState(false);
  const active = (rows ?? []).filter((r) => r.unused + r.inUse > 0).sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
  if (!active.length) return null;
  const one = active.find((r) => r.id === picked);
  const sums = one ?? add(active);
  const shown = open === "open";
  return (
    <article className="mb-4 overflow-hidden rounded-2xl border border-line bg-surface" data-testid="active-batches-balance">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
        <button type="button" aria-expanded={shown} onClick={() => setOpen(shown ? "closed" : "open")} className="inline-flex items-center gap-2 text-sm font-bold text-ink">
          <ChevronDown size={18} className={`text-faint transition-transform ${shown ? "rotate-180" : ""}`} /> Used, lost and left
        </button>
        <span className="text-xs text-muted">{plural(sums.unused)} not used, {sums.inUse.toLocaleString("en-US")} in use, {sums.finished.toLocaleString("en-US")} finished</span>
        {shown && (
          <span className="ml-auto inline-flex flex-wrap items-center gap-3 max-sm:ml-0">
            {one && <Link href={`/dashboards/vouchers/batch/${encodeURIComponent(one.id)}`} className="text-sm font-semibold text-ink underline-offset-2 hover:underline">Open this batch</Link>}
            <select aria-label="Which batch" data-testid="balance-pick" value={one?.id ?? ""} onChange={(e) => setPicked(e.target.value)} className="h-9 max-w-[260px] rounded-lg border border-line bg-surface px-2.5 text-sm font-medium text-ink-2 outline-none focus:border-focus">
              <option value="">All {plural(active.length, "active batch")}</option>
              {active.map((r) => <option key={r.id} value={r.id}>{r.reference} ({r.packageName})</option>)}
            </select>
          </span>
        )}
      </div>
      {shown && (
        <div className="border-t border-line">
          <Figures sums={sums} />
          {active.length > 1 && (
            <>
              <button type="button" aria-expanded={list} data-testid="balance-each" onClick={() => setList((v) => !v)} className="w-full border-t border-line px-5 py-2.5 text-sm font-semibold text-ink hover:bg-soft">{list ? "Hide the list" : "Show each batch"}</button>
              {list && (
                <div className="max-h-[420px] overflow-auto border-t border-line-soft">
                  <table className="w-full min-w-[820px] text-left text-sm" data-testid="balance-list">
                    <thead className="sticky top-0 bg-soft-2 text-xs text-muted"><tr>{["Batch", "Vouchers", "Time given", "Used", "Lost", "Left", "Data given", "Used", "Lost", "Left"].map((h, i) => <th key={i} className="px-3 py-2 font-semibold first:pl-5">{h}</th>)}</tr></thead>
                    <tbody className="divide-y divide-line-soft">
                      {active.map((r) => (
                        <tr key={r.id} className="text-ink-2">
                          <td className="py-2 pl-5 pr-3"><Link href={`/dashboards/vouchers/batch/${encodeURIComponent(r.id)}`} className="font-semibold text-ink underline-offset-2 hover:underline">{r.reference}</Link><span className="block text-xs text-muted">{r.packageName}</span></td>
                          <td className="px-3">{r.vouchers.toLocaleString("en-US")}</td>
                          {r.time.vouchers ? [r.time.given, r.time.used, r.time.lost, r.time.left].map((n, i) => <td key={i} className="whitespace-nowrap px-3">{hoursText(n)}{i === 2 && r.time.unknown > 0 && <span className="block text-xs text-muted">{hoursText(r.time.unknown)} not recorded</span>}</td>) : <><td className="px-3">No limit</td><td className="whitespace-nowrap px-3">{hoursText(r.openTime.online)}</td><td className="px-3">—</td><td className="px-3">—</td></>}
                          {r.data.vouchers ? [r.data.given, r.data.used, r.data.lost, r.data.left].map((n, i) => <td key={i} className="whitespace-nowrap px-3">{dataText(n)}</td>) : <><td className="px-3">No limit</td><td className="whitespace-nowrap px-3">{dataText(r.openData.used)}</td><td className="px-3">—</td><td className="px-3">—</td></>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </article>
  );
}
