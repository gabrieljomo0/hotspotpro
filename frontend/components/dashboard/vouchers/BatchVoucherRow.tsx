"use client";

// One voucher in an open batch: a table row on a computer, a card on a phone. Time and data left have a bar;
// adding more, renewing and the rest are in its three dots.

import { useHolderName } from "./voucherSide";
import Link from "@/components/shared/AppLink";
import { Check, Copy } from "lucide-react";
import { voucherBatchHref } from "../active-users/ActiveUserActionsMenu";
import { useDashboard } from "../context/DashboardContext";
import type { Voucher } from "../shared/types";
import { useCodeText } from "./voucherRights";
import { isUsedUp, voucherState } from "./usedUp";
import { VoucherActions } from "./VoucherActions";
import { MeterView, voucherMeters } from "./VoucherAllowance";

export function BatchVoucherRow({ voucher, columns, ticked, copied, soldAt, onTick, onCopy, onDelete }: {
  voucher: Voucher; /** Which of the two this list shows. */ columns: { time: boolean; data: boolean }; ticked: boolean; copied: boolean; soldAt: string; onTick: () => void; onCopy: () => void; onDelete: (code: string) => void;
}) {
  const { holderOf } = useHolderName();
  const { onlineCodes, outOfRange, packages } = useDashboard();
  const { shown, codeText } = useCodeText();
  const key = voucher.code.toUpperCase();
  const state = voucherState(voucher);
  const online = onlineCodes.has(key);
  const meters = voucherMeters(voucher, packages.find((p) => p.name === voucher.packageName));
  const agent = holderOf(voucher);
  const who = voucher.redeemerPhone ?? voucher.usedByCustomerId;
  const cell = "px-3 py-3 align-middle max-md:block max-md:p-0";
  const wide = "max-md:col-span-2";
  return (
    <tr data-testid="batch-voucher" className={`border-t border-line-soft hover:bg-soft/40 max-md:relative max-md:grid max-md:grid-cols-2 max-md:gap-x-4 max-md:gap-y-3 max-md:p-4 ${ticked ? "bg-tint/40" : ""}`}>
      <td className={`${cell} ${wide} md:pl-4`}>
        <div className="flex items-center gap-3">
          <input type="checkbox" checked={ticked} onChange={onTick} aria-label={`Tick ${voucher.code}`} className="h-5 w-5 shrink-0 cursor-pointer accent-focus" />
          <div className="min-w-0">
            <span className="flex items-center gap-1">
              {shown ? <Link href={voucherBatchHref(voucher.batchId ?? "", voucher.code)} replace scroll={false} data-testid="voucher-open" title="Open this voucher" className="whitespace-nowrap font-mono text-base font-bold text-ink hover:underline">{voucher.code}</Link> : <span className="whitespace-nowrap font-mono text-base font-bold text-ink">{codeText(voucher.code)}</span>}
              {shown && <button type="button" onClick={onCopy} aria-label={`Copy ${voucher.code}`} title="Copy code" className="rounded p-1.5 text-faint hover:bg-soft hover:text-ink">{copied ? <Check size={14} className="tone-green" /> : <Copy size={14} />}</button>}
            </span>
            {voucher.password && voucher.password !== voucher.code && <span className="block text-xs text-muted">Password <span className="font-mono text-ink-2">{codeText(voucher.password)}</span></span>}
          </div>
        </div>
      </td>
      <td className={cell}>
        <span className="flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-ink"><span className="h-2.5 w-2.5 rounded-full" style={{ background: state.color }} />{state.label}</span>
        {voucher.activatedAtMs && !isUsedUp(voucher) && (
          <span data-testid="voucher-online" className={`mt-0.5 block whitespace-nowrap pl-4 text-xs font-semibold ${online ? "is-on" : "text-muted"}`}>{online ? "Online now" : outOfRange.has(key) ? "Out of range" : "Offline"}</span>
        )}
      </td>
      <td className={cell}>
        <span className="block text-sm text-ink">{who ?? (voucher.status === "Available" ? "Not sold yet" : "No number")}</span>
        <span className="block text-xs text-muted" data-testid="voucher-sold-at">{[soldAt, voucher.saleType !== "Unassigned" && voucher.saleType, agent].filter(Boolean).join(" · ")}</span>
      </td>
      {columns.time && <td className={`${cell} md:w-36`}><span className="mb-0.5 block text-xs text-muted md:hidden">Time left</span><MeterView meter={meters.time} name="Time" /></td>}
      {columns.data && <td className={`${cell} md:w-32`}><span className="mb-0.5 block text-xs text-muted md:hidden">Data left</span><MeterView meter={meters.data} name="Data" /></td>}
      <td className={`${cell} text-right max-md:absolute max-md:right-2 max-md:top-3 md:pr-4`}>
        <VoucherActions voucher={voucher} onDelete={onDelete} inBatch />
      </td>
    </tr>
  );
}
