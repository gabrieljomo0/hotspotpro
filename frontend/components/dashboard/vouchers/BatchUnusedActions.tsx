"use client";

// A batch page's own box: do one thing to every voucher of the batch that nobody has used yet.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, CalendarX, Clock, Database, Trash2, Unlock } from "lucide-react";
import { useDashboard } from "../context/DashboardContext";
import { askConfirm, makeConfirmCode } from "../shared/askConfirm";
import { InfoTip } from "../shared/InfoTip";
import type { Voucher } from "../shared/types";

const BUTTON = "inline-flex h-10 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-sm font-semibold text-ink-2 hover:bg-soft disabled:opacity-50";
const FIELD = "h-10 rounded-lg border border-line bg-surface px-2.5 text-sm outline-none focus:border-focus";
const UNIT = { Minutes: 1, Hours: 60, Days: 1440 } as const;

export function BatchUnusedActions({ vouchers }: { vouchers: Voucher[] }) {
  const { voucherAction, expireVouchers, deleteVoucher } = useDashboard();
  const router = useRouter();
  const [adding, setAdding] = useState<"extend" | "topup" | null>(null);
  const [amount, setAmount] = useState("1");
  const [unit, setUnit] = useState<keyof typeof UNIT>("Hours");
  const [busy, setBusy] = useState(false);

  const unused = vouchers.filter((v) => v.status === "Available");
  if (!unused.length) return null;
  const blocked = unused.filter((v) => v.hold);
  const open = unused.filter((v) => !v.hold);
  const codes = (list: Voucher[]) => list.map((v) => v.code);
  const many = (n: number) => `${n} unused voucher${n === 1 ? "" : "s"}`;
  const n = Number(amount);
  const right = n > 0 && (adding === "topup" ? n <= 10_000 : n * UNIT[unit] <= 366 * 1440);

  async function run(question: string, label: string, act: () => unknown, code = false) {
    if (!(await askConfirm(question, label, code ? { code: makeConfirmCode() } : undefined))) return;
    setBusy(true);
    await act();
    setBusy(false);
  }
  const leave = () => { if (unused.length === vouchers.length) router.push("/dashboards/vouchers"); };

  return (
    <section className="mb-6 rounded-2xl border border-line bg-surface p-5" data-testid="batch-unused">
      <h3 className="mb-3 flex flex-wrap items-center gap-2 text-base font-bold text-ink">
        Unused vouchers ({unused.length})
        {blocked.length > 0 && <span className="text-sm font-semibold" style={{ color: "#dc2626" }} data-testid="batch-blocked">{blocked.length} blocked</span>}
        <InfoTip label="What this changes">Only vouchers nobody has used or bought. Customers already on this batch are not touched. A blocked voucher does not work until you unblock it: use it when a printed sheet is lost.</InfoTip>
      </h3>
      <div className="flex flex-wrap items-center gap-2">
        {open.length > 0 && (
          <button type="button" disabled={busy} data-testid="unused-block" className={BUTTON} onClick={() => void run(`Block ${many(open.length)}? Nobody can sign in with them until you unblock them.`, "Block them", () => voucherAction(codes(open), "block"))}><Ban size={15} /> Block all</button>
        )}
        {blocked.length > 0 && (
          <button type="button" disabled={busy} data-testid="unused-unblock" className={BUTTON} onClick={() => void run(`Unblock ${many(blocked.length)}? They work again.`, "Unblock them", () => voucherAction(codes(blocked), "unblock"))}><Unlock size={15} /> Unblock all</button>
        )}
        <button type="button" disabled={busy} data-testid="unused-extend" aria-expanded={adding === "extend"} className={BUTTON} onClick={() => setAdding(adding === "extend" ? null : "extend")}><Clock size={15} /> Add time</button>
        <button type="button" disabled={busy} data-testid="unused-topup" aria-expanded={adding === "topup"} className={BUTTON} onClick={() => setAdding(adding === "topup" ? null : "topup")}><Database size={15} /> Add data</button>
        <button type="button" disabled={busy} data-testid="unused-expire" className={BUTTON} onClick={() => void run(`Mark ${many(unused.length)} as expired? They stop working and go to the Trash.`, "Mark as expired", () => { expireVouchers(codes(unused)); leave(); }, true)}><CalendarX size={15} /> Mark as expired</button>
        <button type="button" disabled={busy} data-testid="unused-delete" className={BUTTON} style={{ color: "#dc2626" }} onClick={() => void run(`Delete ${many(unused.length)}? Sold ones stay. The deleted ones go to the Trash.`, "Delete them", () => { deleteVoucher(codes(unused)); leave(); }, true)}><Trash2 size={15} /> Delete unused</button>
      </div>
      {adding && (
        <form
          className="mt-3 flex flex-wrap items-center gap-2"
          data-testid="unused-add"
          onSubmit={(e) => {
            e.preventDefault();
            if (!right) return;
            const what = adding === "topup" ? `${n} GB` : `${n} ${n === 1 ? unit.slice(0, -1).toLowerCase() : unit.toLowerCase()}`;
            void run(`Add ${what} to ${many(unused.length)}?`, `Add ${what}`, async () => {
              if (await voucherAction(codes(unused), adding, adding === "topup" ? { gb: n } : { minutes: n * UNIT[unit] })) setAdding(null);
            });
          }}
        >
          <input type="number" min={0.1} step="any" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="How much" data-testid="unused-amount" className={`${FIELD} w-24`} />
          {adding === "topup" ? <span className="text-sm font-semibold text-ink-2">GB</span> : (
            <select value={unit} onChange={(e) => setUnit(e.target.value as keyof typeof UNIT)} aria-label="Unit" className={FIELD}>{Object.keys(UNIT).map((u) => <option key={u}>{u}</option>)}</select>
          )}
          <button type="submit" disabled={!right || busy} data-testid="unused-apply" className="h-10 rounded-lg bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-50">{adding === "topup" ? "Add data to all" : "Add time to all"}</button>
        </form>
      )}
    </section>
  );
}
