"use client";

// Pay agents their commission, one at a time (one agent, or everyone owed on payday).
// You send the money from your own Mobile Money (your PIN is entered on your phone, never here),
// then type the transaction ID and record it. The agent gets a message in their dashboard.

import { useState } from "react";
import { Check, Copy, Phone, X } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { money } from "@/components/dashboard/shared/currency";
import type { AgentProfile } from "@/components/dashboard/shared/types";

export type PayItem = { agent: AgentProfile; owed: number };
const METHODS = ["Mobile Money", "Cash", "Bank Transfer", "Other"];

export function PayAgentsDialog({ queue, onClose }: { queue: PayItem[]; onClose: (paidCount: number) => void }) {
  const { recordAgentPayout, showToast } = useDashboard();
  const [index, setIndex] = useState(0);
  const [paid, setPaid] = useState(0);
  const item = queue[index];
  const [form, setForm] = useState(() => fresh(queue[0]));
  const [copied, setCopied] = useState(false);

  function fresh(it?: PayItem) {
    return { amount: it ? String(it.owed) : "", number: it?.agent.phone ?? "", method: "Mobile Money", reference: "", note: "Commission" };
  }
  function next(didPay: boolean) {
    const count = paid + (didPay ? 1 : 0);
    if (index + 1 >= queue.length) return onClose(count);
    setPaid(count);
    setIndex(index + 1);
    setForm(fresh(queue[index + 1]));
    setCopied(false);
  }

  async function record() {
    const amount = Number(form.amount);
    if (!(amount > 0)) return showToast("Enter the amount you paid.");
    if (form.method === "Mobile Money" && !form.reference.trim()) return showToast("Type the MoMo transaction ID, so you can find this payment later.");
    recordAgentPayout({
      agentId: item.agent.id,
      amount,
      method: form.method,
      reference: form.reference,
      note: [form.note, form.method === "Mobile Money" && form.number ? `to ${form.number}` : ""].filter(Boolean).join(" "),
      atMs: Date.now(),
    });
    // Tell the agent in their dashboard.
    await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ agentId: item.agent.id, text: `You've been paid ${money(amount)} (${form.note || "commission"}) by ${form.method}${form.reference ? `, reference ${form.reference}` : ""}.` }),
    }).catch(() => null);
    next(true);
  }

  if (!item) return null;
  const input = "h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-focus";

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Pay agent" data-testid="pay-agents-dialog">
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-surface shadow-xl">
        <div className="flex items-center gap-2 border-b border-line-soft px-5 py-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-muted">{queue.length > 1 ? `Agent ${index + 1} of ${queue.length}` : "Pay agent"}</p>
            <p className="truncate text-lg font-black text-ink">{item.agent.name}</p>
          </div>
          <button type="button" aria-label="Close" onClick={() => onClose(paid)} className="ml-auto rounded-lg p-1.5 text-muted hover:bg-soft"><X size={18} /></button>
        </div>
        <div className="space-y-3 px-5 py-4">
          <p className="rounded-lg bg-soft px-3 py-2 text-sm text-ink-2">
            Owed now: <b className="text-ink">{money(item.owed)}</b>
          </p>
          <label className="block text-xs font-semibold text-ink-2">
            Amount
            <input type="number" min={0} step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={`${input} mt-1`} data-testid="pay-amount" />
          </label>
          <label className="block text-xs font-semibold text-ink-2">
            Paid with
            <select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })} className={`${input} mt-1`}>
              {METHODS.map((m) => <option key={m}>{m}</option>)}
            </select>
          </label>
          {form.method === "Mobile Money" && (
            <div className="space-y-2 rounded-xl border border-line p-3">
              <label className="block text-xs font-semibold text-ink-2">
                Their MoMo number
                <div className="mt-1 flex gap-2">
                  <input value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} className={input} data-testid="pay-number" />
                  <button type="button" onClick={() => { void navigator.clipboard?.writeText(form.number); setCopied(true); }} className="inline-flex h-10 shrink-0 items-center gap-1 rounded-lg border border-line px-3 text-xs font-semibold text-ink-2 hover:bg-soft">
                    {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy"}
                  </button>
                </div>
              </label>
              <p className="text-xs text-muted">
                Send the money from your MoMo app or <a href="tel:*170%23" className="inline-flex items-center gap-0.5 font-semibold text-ink underline"><Phone size={11} />*170#</a>. You type your PIN on your phone; HotspotPro never asks for it. Then put the transaction ID below.
              </p>
            </div>
          )}
          <label className="block text-xs font-semibold text-ink-2">
            {form.method === "Mobile Money" ? "MoMo transaction ID" : "Reference (optional)"}
            <input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} className={`${input} mt-1`} data-testid="pay-reference" />
          </label>
          <label className="block text-xs font-semibold text-ink-2">
            What for
            <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={`${input} mt-1`} />
          </label>
        </div>
        <div className="flex gap-2 border-t border-line-soft px-5 py-3">
          {queue.length > 1 && (
            <button type="button" onClick={() => next(false)} className="h-10 rounded-lg border border-line px-4 text-sm font-semibold text-ink-2 hover:bg-soft" data-testid="pay-skip">
              Skip
            </button>
          )}
          <button type="button" onClick={() => void record()} className="ml-auto h-10 rounded-lg bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover" data-testid="pay-record">
            {queue.length > 1 && index + 1 < queue.length ? "Record and next" : "Record payment"}
          </button>
        </div>
      </div>
    </div>
  );
}
