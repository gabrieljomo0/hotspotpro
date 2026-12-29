"use client";

// A batch page opened from one of its vouchers: that voucher on one line, with its own actions.

import { useHolderName } from "./voucherSide";
import Link from "next/link";
import { X } from "lucide-react";
import { voucherUsageHref } from "../active-users/ActiveUserActionsMenu";
import { useDashboard } from "../context/DashboardContext";
import type { Voucher } from "../shared/types";
import { isUsedUp, voucherState } from "./usedUp";
import { VoucherActions } from "./VoucherActions";
import { formatBytes, formatLeft, voucherLeft } from "./voucherLeft";

export function OpenedVoucher({ voucher, wholeBatchHref, onDelete }: { voucher: Voucher; wholeBatchHref: string; onDelete: (code: string) => void }) {
  const { packages, onlineCodes } = useDashboard();
  const { holderOf } = useHolderName();
  const state = voucherState(voucher);
  const unused = voucher.status === "Available";
  const left = voucherLeft(voucher, packages.find((p) => p.name === voucher.packageName));
  const online = onlineCodes.has(voucher.code.toUpperCase());
  const facts: [string, string | null | undefined][] = [
    ["Customer", voucher.redeemerPhone],
    ["Agent", holderOf(voucher)],
    ["Time left", unused || isUsedUp(voucher) || left.msLeft === null ? null : formatLeft(left.msLeft)],
    ["Data used", unused ? null : formatBytes(left.bytesUsed)],
    ["Data left", unused || left.bytesLeft === null ? null : formatBytes(left.bytesLeft)],
  ];
  return (
    <section className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-2.5 rounded-xl border border-focus bg-surface px-4 py-3" data-testid="opened-voucher" aria-label={`Voucher ${voucher.code}`}>
      <div>
        <p className="text-xs font-semibold text-muted">Voucher you opened</p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {unused ? <b className="font-mono text-base text-ink">{voucher.code}</b> : <Link href={voucherUsageHref(voucher.code)} className="font-mono text-base font-bold text-ink hover:underline">{voucher.code}</Link>}
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-2"><span className="h-2 w-2 rounded-full" style={{ background: state.color }} />{state.label}</span>
          {online && <span className="is-on inline-flex items-center gap-1.5 text-xs font-semibold"><span className="is-on-dot h-2 w-2 rounded-full" />Online</span>}
        </p>
      </div>
      {facts.filter(([, value]) => value).map(([label, value]) => (
        <div key={label}><p className="text-xs font-semibold text-muted">{label}</p><p className="text-sm font-semibold text-ink">{value}</p></div>
      ))}
      <div className="flex items-center gap-2 sm:ml-auto">
        <VoucherActions voucher={voucher} onDelete={onDelete} inBatch labelled />
        <Link href={wholeBatchHref} replace scroll={false} data-testid="whole-batch" className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line-strong bg-surface px-3 text-sm font-semibold text-ink-2 hover:bg-soft"><X size={14} /> Whole batch</Link>
      </div>
    </section>
  );
}
