"use client";

// Pay agents their commission, one at a time (one agent, or everyone owed on payday).
// You send the money from your own Mobile Money (your PIN is entered on your phone, never here),
// then type the transaction ID and record it. The agent gets a message in their dashboard.

import { useEffect, useRef, useState } from "react";
import { Check, Copy, Loader2, Phone, Send, X } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { money } from "@/components/dashboard/shared/currency";
import { askConfirm } from "@/components/dashboard/shared/askConfirm";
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
  // Sending by Hubtel (Settings -> Payments -> Agent payouts).
  const [auto, setAuto] = useState<{ ready: boolean; test: boolean; reason?: string } | null>(null);
  const [sending, setSending] = useState<{ id: string; status: string; reason?: string; started: number } | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    void fetch("/api/payouts", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => alive.current && setAuto(d));
    return () => {
      alive.current = false;
    };
  }, []);

  async function sendNow() {
    const amount = Number(form.amount);
    if (!(amount > 0)) return showToast("Enter the amount to send.");
    if (!(await askConfirm(`Send ${money(amount)} to ${item.agent.name} on MoMo ${form.number}? ${auto?.test ? "Test copy: no real money moves." : "This sends real money from your Hubtel payout account."}`, "Send money", { calm: true }))) return;
    setSending({ id: "", status: "sending", started: Date.now() });
    const r = await fetch("/api/payouts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ agentId: item.agent.id, amount, phone: form.number, note: form.note }) }).catch(() => null);
    const body = (await r?.json().catch(() => null)) as { message?: string; payout?: { id: string; status: string; reason?: string } } | null;
    if (!r?.ok || !body?.payout) {
      setSending(null);
      return showToast(body?.message ?? "Could not reach the server.");
    }
    let p = body.payout;
    const started = Date.now();
    // Wait for Hubtel's answer (up to 2 minutes here; the server keeps checking after that).
    while (alive.current && p.status === "pending" && Date.now() - started < 120_000) {
      setSending({ id: p.id, status: "pending", reason: p.reason, started });
      await new Promise((ok) => setTimeout(ok, 4000));
      const again = await fetch(`/api/payouts?id=${p.id}`, { cache: "no-store" }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
      if (again?.payout) p = again.payout;
    }
    if (!alive.current) return;
    if (p.status === "paid") {
      setSending(null);
      showToast(`${money(amount)} sent to ${item.agent.name}.`);
      return next(true);
    }
    setSending({ id: p.id, status: p.status, reason: p.reason, started });
  }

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
        {sending && sending.status !== "sending" && (
          <p className={`mx-5 mb-3 rounded-lg px-3 py-2 text-sm ${sending.status === "failed" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-900"}`} role="status" data-testid="pay-send-status">
            {sending.status === "failed"
              ? `Not sent: ${sending.reason ?? "Hubtel turned it down."}`
              : Date.now() - sending.started >= 120_000
                ? "Hubtel hasn't confirmed yet. It will show as paid in Agent payments once it does; you can move on."
                : "Sent to Hubtel. Waiting for the network to confirm…"}
          </p>
        )}
        {form.method === "Mobile Money" && auto && !auto.ready && (
          <p className="mx-5 mb-3 text-xs text-muted">Want HotspotPro to send it for you? {auto.reason}</p>
        )}
        <div className="flex flex-wrap gap-2 border-t border-line-soft px-5 py-3">
          {queue.length > 1 && (
            <button type="button" onClick={() => next(false)} className="h-10 rounded-lg border border-line px-4 text-sm font-semibold text-ink-2 hover:bg-soft" data-testid="pay-skip">
              Skip
            </button>
          )}
          {form.method === "Mobile Money" && auto?.ready && (
            <button type="button" disabled={!!sending} onClick={() => void sendNow()} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50" data-testid="pay-send-momo">
              {sending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
              {sending ? "Sending…" : `Send by MoMo now${auto.test ? " (test)" : ""}`}
            </button>
          )}
          <button type="button" disabled={!!sending && sending.status !== "failed"} onClick={() => void record()} className="ml-auto h-10 rounded-lg bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover" data-testid="pay-record">
            {queue.length > 1 && index + 1 < queue.length ? "Record and next" : "Record payment"}
          </button>
        </div>
      </div>
    </div>
  );
}
