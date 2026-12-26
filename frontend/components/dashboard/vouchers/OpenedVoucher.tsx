"use client";

// The voucher picked out of its batch: its time and data with a button to add more to each, who has it,
// and everything else that can be done with it.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BarChart3, Clock, Database, Plus, RotateCcw, X } from "lucide-react";
import { dateTimeText } from "@/lib/dates";
import { voucherUsageHref } from "../active-users/ActiveUserActionsMenu";
import { useDashboard } from "../context/DashboardContext";
import type { Voucher } from "../shared/types";
import { voucherState } from "./usedUp";
import { VoucherActions } from "./VoucherActions";
import { AddDialog, MeterView, useMayAdd, voucherMeters, type Part } from "./VoucherAllowance";
import { askRenew } from "./VoucherMenu";

const BUTTON = "inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg px-4 text-sm font-bold";

export function OpenedVoucher({ voucher, wholeBatchHref, onDelete }: { voucher: Voucher; wholeBatchHref: string; onDelete: (code: string) => void }) {
  const { packages, onlineCodes, findAgent, renewUser } = useDashboard();
  const [adding, setAdding] = useState<Part | null>(null);
  const ref = useRef<HTMLElement>(null);
  const may = useMayAdd(voucher);
  // Picked from the list further down: bring it into view.
  useEffect(() => ref.current?.scrollIntoView({ block: "center" }), [voucher.code]);

  const state = voucherState(voucher);
  const unused = voucher.status === "Available";
  const online = onlineCodes.has(voucher.code.toUpperCase());
  const meters = voucherMeters(voucher, packages.find((p) => p.name === voucher.packageName));
  const facts: [string, string | null | undefined][] = [
    ["Package", voucher.packageName],
    ["Password", voucher.password !== voucher.code ? voucher.password : null],
    ["Customer", voucher.redeemerPhone],
    ["Agent", findAgent(voucher.agentId)?.name],
    ["Sold", !unused && voucher.usedAtMs ? dateTimeText(voucher.usedAtMs) : null],
    ["First sign-in", voucher.activatedAtMs ? dateTimeText(voucher.activatedAtMs) : null],
  ];
  const parts = [
    { part: "time" as const, title: unused ? "Time it gives" : "Time left", icon: Clock, word: "Add time", ok: may.time },
    { part: "data" as const, title: unused ? "Data it gives" : "Data left", icon: Database, word: "Add data", ok: may.data },
  ];
  return (
    <section ref={ref} className="mb-4 scroll-mt-24 rounded-2xl border-2 border-focus bg-surface" data-testid="opened-voucher" aria-label={`Voucher ${voucher.code}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 pt-4 md:px-5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1">
          <h2 className="break-all font-mono text-2xl font-bold text-ink">{voucher.code}</h2>
          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-ink"><span className="h-2.5 w-2.5 rounded-full" style={{ background: state.color }} />{state.label}</span>
          {online && <span className="is-on inline-flex items-center gap-1.5 text-sm font-bold"><span className="is-on-dot h-2.5 w-2.5 rounded-full" />Online now</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {may.renew && <button type="button" data-testid="opened-renew" onClick={() => void askRenew(voucher, renewUser)} className={`${BUTTON} bg-primary text-on-primary hover:bg-primary-hover`}><RotateCcw size={15} /> Renew</button>}
          {!unused && <Link href={voucherUsageHref(voucher.code)} className={`${BUTTON} border border-line-strong text-ink-2 hover:bg-soft`}><BarChart3 size={15} /> Details</Link>}
          <VoucherActions voucher={voucher} onDelete={onDelete} inBatch labelled />
          <Link href={wholeBatchHref} replace scroll={false} aria-label="Close this voucher and see the whole batch" title="Whole batch" data-testid="whole-batch" className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-soft hover:text-ink"><X size={18} /></Link>
        </div>
      </div>

      <div className="grid gap-3 p-4 md:grid-cols-2 md:px-5">
        {parts.map(({ part, title, icon: Icon, word, ok }) => (
          <div key={part} className="flex items-end gap-4 rounded-xl bg-soft p-4" data-testid={`opened-${part}`}>
            <div className="min-w-0 flex-1">
              <p className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-muted"><Icon size={15} /> {title}</p>
              <MeterView meter={meters[part]} name={title} large />
            </div>
            {ok && <button type="button" data-testid={`opened-add-${part}`} onClick={() => setAdding(part)} className={`${BUTTON} shrink-0 bg-primary text-on-primary hover:bg-primary-hover`}><Plus size={16} /> {word}</button>}
          </div>
        ))}
      </div>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t border-line px-4 py-3.5 sm:flex sm:flex-wrap sm:gap-x-10 md:px-5">
        {facts.filter(([, value]) => value).map(([label, value]) => (
          <div key={label} className="min-w-0"><dt className="text-xs text-muted">{label}</dt><dd className="break-words text-sm font-semibold text-ink">{value}</dd></div>
        ))}
      </dl>
      {adding && <AddDialog part={adding} vouchers={[voucher]} onClose={() => setAdding(null)} />}
    </section>
  );
}
