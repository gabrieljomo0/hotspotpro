"use client";

// Revenue → Vouchers bought: every voucher behind the revenue of the chosen dates, day by day, with its details.
// One stays here after it is cleaned up from the voucher list, until the owner deletes it for good.

import { saveTable } from "@/lib/pdf";
import { usePortal } from "@/components/shared/portalView";
import { useCodeText } from "../vouchers/voucherRights";
import { VoucherCode } from "../vouchers/VoucherCode";
import { useState } from "react";
import { Search } from "lucide-react";

import { dateTimeText, dayText } from "@/lib/dates";
import type { AgentSale } from "@/components/agent-portal/salesData";
import { useDashboard } from "../context/DashboardContext";
import { sym } from "../shared/currency";
import { InfoTip } from "../shared/InfoTip";
import { revenueDate } from "../shared/revenueDay";
import type { Voucher } from "../shared/types";
import { askFree, canBeFree } from "../vouchers/freeVoucher";
import { voucherState } from "../vouchers/usedUp";
import { formatBytes, formatLeft, voucherLeft } from "../vouchers/voucherLeft";
import { channelOf, saleTimeMs } from "./sales";

const PAGE = 100;
const money = (n: number) => `${sym()} ${(Math.round(n * 100) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const words = (n: number) => `${n.toLocaleString()} voucher${n === 1 ? "" : "s"}`;
const total = (list: AgentSale[]) => list.reduce((sum, s) => sum + s.amount, 0);

/** `sales`: the paid sales of the chosen dates (and site, router or agent). */
export function SoldVouchers({ sales, label }: { sales: AgentSale[]; label: string }) {
  const { agents, packages, voucherBatches, voucherTrash, voucherAction, currentAgent } = useDashboard();
  const portal = usePortal();
  const { codeText } = useCodeText();
  // Who bought it: with "view transaction history" only.
  const seesCustomer = !portal || portal.can("transactions.viewHistory");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [now] = useState(() => Date.now());

  const agentName = new Map(agents.map((a) => [a.id, a.name]));
  const batchName = new Map(voucherBatches.map((b) => [b.id, b.reference]));
  const packageOf = new Map(packages.map((p) => [p.name, p]));
  const inTrash = new Set(voucherTrash.flatMap((e) => e.vouchers.map((v) => v.code.toLowerCase())));

  const kept = sales.filter((s) => !s.voucher.purgedAtMs);
  const purged = sales.filter((s) => s.voucher.purgedAtMs);
  const q = query.trim().toLowerCase();
  const found = kept
    .filter(({ voucher: v, seller }) => !q || [v.code, v.packageName, v.redeemerPhone, agentName.get(seller)].some((x) => x?.toLowerCase().includes(q)))
    .sort((a, b) => saleTimeMs(b.voucher) - saleTimeMs(a.voucher));

  // The day's own totals count all of it, also when only part of the day is on screen.
  const dayOf = (s: AgentSale) => revenueDate(saleTimeMs(s.voucher)).toDateString();
  const byDay = new Map<string, AgentSale[]>();
  for (const s of found) {
    const list = byDay.get(dayOf(s));
    if (list) list.push(s);
    else byDay.set(dayOf(s), [s]);
  }
  const onScreen = new Set(found.slice(0, shown).map((s) => s.voucher.code));

  function row({ voucher, amount, seller }: AgentSale) {
    // One that left the list: what was known about it on that day.
    const v: Voucher = { ...voucher, ...voucher.last };
    const state = voucherState(v);
    const left = voucherLeft(v, packageOf.get(v.packageName), now);
    const where = inTrash.has(v.code.toLowerCase()) ? "In the Trash" : v.removedAtMs ? `Cleaned up ${dayText(v.removedAtMs)}` : null;
    const batch = v.batchId ? batchName.get(v.batchId) ?? v.soldBatch?.reference : null;
    const online = channelOf(v) === "Online";
    const cell = "min-w-0 px-3 py-3 align-middle max-md:block max-md:p-0";
    const name = (text: string) => <span className="block text-xs text-muted md:hidden">{text}</span>;
    const small = "block text-xs text-muted";
    const free = currentAgent.isDefault && canBeFree(v) && (
      <button type="button" data-testid="sold-free" title="It was given for free: take it out of the revenue" onClick={() => void askFree([voucher]).then((ok) => { if (ok) void voucherAction([voucher.code], "free"); })} className="mt-0.5 whitespace-nowrap text-xs font-semibold text-muted underline-offset-2 hover:text-ink hover:underline print:hidden">
        Given for free?
      </button>
    );
    return (
      <tr key={v.code} data-testid="sold-voucher" className="border-t border-line-soft hover:bg-soft/40 max-md:grid max-md:grid-cols-2 max-md:gap-x-4 max-md:gap-y-3 max-md:px-4 max-md:py-3.5">
        <td className={`${cell} md:pl-5`}>
          <VoucherCode code={v.renewalOf ?? v.code} className="font-mono text-base font-bold text-ink" />
          <span className={small}>{[v.packageName, batch].filter(Boolean).join(" · ")}</span>
        </td>
        <td className={`${cell} max-md:text-right md:hidden`}><b className="block text-base text-ink">{money(amount)}</b>{free}</td>
        <td className={cell}>
          {name("Bought")}
          <span className="block whitespace-nowrap text-sm font-semibold text-ink">{dateTimeText(saleTimeMs(v))}</span>
          {v.activatedAtMs && Math.abs(v.activatedAtMs - saleTimeMs(v)) > 60_000 && <span className={small}>Signed in {dateTimeText(v.activatedAtMs)}</span>}
        </td>
        <td className={cell}>
          {name("Customer")}
          <span className="block text-sm text-ink">{(seesCustomer && v.redeemerPhone) || (online ? "Online buyer" : "No number")}</span>
          <span className={small}>{online ? "Online" : "Walk-in"}{agentName.get(seller) ? ` · ${agentName.get(seller)}` : ""}</span>
        </td>
        <td className={cell}>
          {name("Time left")}
          <span className="block text-sm text-ink">{left.msLeft === null ? "—" : formatLeft(left.msLeft)}</span>
          {left.msLeft !== null && <span className={small}>{left.msLeft > 0 ? "Ends" : "Ended"} {dateTimeText(v.expiresAtMs)}</span>}
        </td>
        <td className={cell}>
          {name("Data used")}
          <span className="block text-sm text-ink">{v.bytesUsed === undefined ? "—" : formatBytes(v.bytesUsed)}</span>
          {left.bytesLeft !== null && v.bytesUsed !== undefined && <span className={small}>{formatBytes(left.bytesLeft)} left</span>}
        </td>
        <td className={cell}>
          {name("Status")}
          <span className="flex items-center gap-1.5 text-sm font-semibold text-ink"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: state.color }} />{v.renewalOf ? "Renewed" : v.addedTo ? `Added to ${v.addedTo}` : state.label}</span>
          {where && <span className={`${small} md:pl-4`}>{where}</span>}
        </td>
        <td className={`${cell} text-right font-bold text-ink max-md:hidden md:pr-5`}><span className="block">{money(amount)}</span>{free}</td>
      </tr>
    );
  }

  function download() {
    saveTable("sales", `Sales · ${currentAgent.name}`, [
      ["Bought", "Voucher", "Package", ...(seesCustomer ? ["Customer"] : []), "Sold", `Amount (${sym()})`],
      ...found.map(({ voucher: v, amount }) => [dateTimeText(saleTimeMs(v)), codeText(v.renewalOf ?? v.code), v.packageName, ...(seesCustomer ? [v.redeemerPhone ?? ""] : []), channelOf(v), amount.toFixed(2)]),
    ], label);
  }

  return (
    <article data-testid="sold-vouchers" className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <h3 className="flex items-center gap-2 text-lg font-bold text-ink">
          {words(kept.length)} bought · {label}
          <InfoTip label="About this list">
            Every paid voucher of these dates, by the time it was bought or first used. Giveaways and free trials are left out. If you gave one for free, press Given for free? and it leaves the revenue; you find it again in Vouchers under Giveaway. A used voucher stays here
            after a clean-up, until you delete it and it leaves the Trash. The money it made always stays in your revenue.
          </InfoTip>
        </h3>
        {portal?.can("sales.export") && found.length > 0 && <button type="button" data-testid="sales-export" onClick={download} className="ml-auto h-10 rounded-lg border border-line px-4 text-sm font-semibold text-ink-2 hover:bg-soft print:hidden">Download PDF</button>}
        <div className="relative max-sm:w-full print:hidden">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <input value={query} onChange={(e) => { setQuery(e.target.value); setShown(PAGE); }} placeholder={portal ? "Search code, package or customer" : "Search code, package, customer or agent"} aria-label="Search vouchers bought" className="h-10 w-full rounded-lg border border-line bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus sm:w-80" />
        </div>
      </div>

      {found.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-muted">{kept.length ? "No voucher matches this search." : "No vouchers were bought in these dates."}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm max-md:block md:min-w-[920px]">
            <thead className="text-xs text-muted max-md:hidden">
              <tr>
                {["Voucher", "Bought", "Customer", "Time left", "Data used", "Status"].map((h, i) => <th key={h} className={`px-3 py-2.5 font-semibold ${i === 0 ? "pl-5" : ""}`}>{h}</th>)}
                <th className="py-2.5 pl-3 pr-5 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            {[...byDay].filter(([, list]) => onScreen.has(list[0].voucher.code)).map(([day, list]) => (
              <tbody key={day} className="max-md:block">
                <tr className="border-t border-line bg-soft/60 max-md:block" data-testid="sold-day">
                  <td colSpan={7} className="px-5 py-2.5 max-md:block max-md:px-4">
                    <span className="flex flex-wrap items-center justify-between gap-x-4 text-sm">
                      <b className="text-ink">{dayText(new Date(day), { weekday: "short" })}</b>
                      <span className="text-ink-2">{words(list.length)} · <b className="text-ink">{money(total(list))}</b></span>
                    </span>
                  </td>
                </tr>
                {list.filter((s) => onScreen.has(s.voucher.code)).map(row)}
              </tbody>
            ))}
          </table>
        </div>
      )}

      {found.length > shown && (
        <button type="button" onClick={() => setShown((n) => n + PAGE)} data-testid="sold-more" className="block w-full border-t border-line py-3 text-sm font-semibold text-ink hover:bg-soft print:hidden">
          Show more ({(found.length - shown).toLocaleString()} left)
        </button>
      )}
      {purged.length > 0 && (
        <p className="border-t border-line px-5 py-3 text-sm text-muted" data-testid="sold-purged">
          {words(purged.length)} worth {money(total(purged))} {purged.length === 1 ? "was" : "were"} permanently deleted. The money is still in your revenue.
        </p>
      )}
    </article>
  );
}
