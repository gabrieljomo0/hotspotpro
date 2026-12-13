"use client";

// Small shared pieces for the PPPoE pages: the Customers | Settings tabs, the state pill and the
// Record payment pop-up.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { useDashboard } from "../context/DashboardContext";
import { ModalFrame } from "../agents/detail/ModalFrame";
import { sym } from "../shared/currency";
import {
  addPeriods,
  dateText,
  periodLabel,
  priceNumber,
  STATE_LABEL,
  type PppoeCustomer,
  type PppoePayment,
  type PppoeState,
} from "./pppoe";

export function PppoeTabs() {
  const path = usePathname() ?? "";
  const tabs = [
    { href: "/dashboards/pppoe", label: "Customers", on: path.startsWith("/dashboards/pppoe") },
    { href: "/dashboards/configuration/pppoe", label: "Settings", on: path.startsWith("/dashboards/configuration/pppoe") },
  ];
  return (
    <nav className="mb-5 inline-flex rounded-xl border border-line bg-surface p-1" aria-label="PPPoE" data-testid="pppoe-tabs">
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.on ? "page" : undefined}
          className={`rounded-lg px-4 py-1.5 text-sm font-semibold ${t.on ? "bg-primary text-on-primary" : "text-ink-2 hover:bg-soft"}`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

const TONE: Record<PppoeState, string> = {
  online: "bg-emerald-50 text-emerald-700",
  offline: "bg-soft text-ink-2",
  "cut-off": "bg-red-50 text-red-600",
  suspended: "bg-amber-50 text-amber-700",
};
const DOT: Record<PppoeState, string> = {
  online: "bg-emerald-500",
  offline: "bg-slate-400",
  "cut-off": "bg-red-500",
  suspended: "bg-amber-500",
};

export function StatePill({ state }: { state: PppoeState }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${TONE[state]}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${DOT[state]}`} />
      {STATE_LABEL[state]}
    </span>
  );
}

const METHODS: PppoePayment["method"][] = ["Cash", "Mobile Money", "Bank", "Other"];

/** Payment form fields, used by Record payment and by Add customer (first payment). */
export function PaymentFields({
  pkgPrice,
  value,
  onChange,
  period,
}: {
  pkgPrice: number;
  period: string;
  value: { periods: number; amount: string; method: PppoePayment["method"]; note: string };
  onChange: (next: { periods: number; amount: string; method: PppoePayment["method"]; note: string }) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="block">
        <span className="mb-1 block text-xs font-semibold text-ink-2">Paying for</span>
        <select
          value={value.periods}
          data-testid="pay-periods"
          onChange={(e) => {
            const periods = Number(e.target.value);
            onChange({ ...value, periods, amount: pkgPrice ? String(pkgPrice * periods) : value.amount });
          }}
          className="h-10 w-full rounded-lg border border-line-strong bg-surface px-2 text-sm outline-none focus:border-focus"
        >
          {[1, 2, 3, 4, 5, 6, 9, 12].map((n) => (
            <option key={n} value={n}>
              {n} × {period}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-semibold text-ink-2">Amount ({sym()})</span>
        <input
          value={value.amount}
          inputMode="decimal"
          data-testid="pay-amount"
          onChange={(e) => onChange({ ...value, amount: e.target.value.replace(/[^0-9.]/g, "") })}
          className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm tabular-nums outline-none focus:border-focus"
        />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-semibold text-ink-2">Paid by</span>
        <select
          value={value.method}
          onChange={(e) => onChange({ ...value, method: e.target.value as PppoePayment["method"] })}
          className="h-10 w-full rounded-lg border border-line-strong bg-surface px-2 text-sm outline-none focus:border-focus"
        >
          {METHODS.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
    </div>
  );
}

export function RecordPaymentModal({ customer, onClose }: { customer: PppoeCustomer; onClose: () => void }) {
  const { packages, recordPppoePayment } = useDashboard();
  const pkg = packages.find((p) => p.id === customer.packageId);
  const price = priceNumber(pkg?.price);
  const [form, setForm] = useState({ periods: 1, amount: price ? String(price) : "", method: "Cash" as PppoePayment["method"], note: "" });
  // eslint-disable-next-line react-hooks/purity -- a preview of the new date, from the moment the pop-up renders
  const now = Date.now();
  const until = addPeriods(pkg, Math.max(now, customer.dueAtMs), form.periods);
  const amount = Number(form.amount);

  return (
    <ModalFrame title="Record payment" subtitle={customer.name} onClose={onClose} testId="pppoe-pay-modal">
      <div className="space-y-4">
        <PaymentFields pkgPrice={price} period={periodLabel(pkg)} value={form} onChange={setForm} />
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-ink-2">Note (optional)</span>
          <input
            value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value.slice(0, 120) })}
            placeholder="e.g. MoMo reference"
            className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm outline-none focus:border-focus"
          />
        </label>
        <p className="rounded-lg bg-soft px-3 py-2 text-sm text-ink-2">
          Paid up until <b className="text-ink">{dateText(until)}</b>
          {customer.dueAtMs <= now ? ". The line comes back on at the router's next check-in." : "."}
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-line-strong px-4 py-2 text-sm font-semibold text-ink-2 hover:bg-soft">
            Cancel
          </button>
          <button
            type="button"
            data-testid="pay-save"
            disabled={!(amount >= 0) || form.amount === ""}
            onClick={() => {
              recordPppoePayment(customer.id, { periods: form.periods, amount, method: form.method, note: form.note.trim() || undefined });
              onClose();
            }}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-40"
          >
            Save payment
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}
