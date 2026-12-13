"use client";

// Payment → Agent payments: money between you and your agents.
//   Received from agents — end-of-month settlements (for vouchers you gave them on trust) and wallet
//   top-ups (agents paying up front).
//   Paid to agents — commission or anything else you paid an agent; recorded here.

import { useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { Figure, PaymentTabs } from "@/components/dashboard/payments/PaymentTabs";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { money } from "@/components/dashboard/shared/currency";

type Row = { id: string; agentId: string; atMs: number; amount: number; type: string; method: string; reference: string; note: string };
const METHODS = ["Mobile Money", "Cash", "Bank Transfer", "Other"];
const fmtDate = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
const today = () => new Date().toISOString().slice(0, 10);

export default function AgentPaymentsPage() {
  const { agents, agentCollections, agentPayments, recordAgentPayout } = useDashboard();
  const [view, setView] = useState<"received" | "paid">("received");
  const [query, setQuery] = useState("");
  const [agentFilter, setAgentFilter] = useState("");
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ agentId: "", amount: "", method: "Mobile Money", reference: "", note: "", date: today() });

  const nameOf = useMemo(() => new Map(agents.map((a) => [a.id, a.name])), [agents]);

  const received: Row[] = useMemo(
    () =>
      [
        ...agentCollections.map((c) => ({ id: c.id, agentId: c.agentId, atMs: c.collectedOnMs, amount: c.amount, type: "Settlement", method: c.method, reference: c.reference, note: c.note })),
        ...agentPayments
          .filter((p) => p.kind === "topup")
          .map((p) => ({ id: p.id, agentId: p.agentId, atMs: p.atMs, amount: p.amount, type: "Paid up front", method: p.method, reference: p.reference, note: p.note })),
      ].sort((a, b) => b.atMs - a.atMs),
    [agentCollections, agentPayments],
  );
  const paid: Row[] = useMemo(
    () =>
      agentPayments
        .filter((p) => p.kind === "payout")
        .map((p) => ({ id: p.id, agentId: p.agentId, atMs: p.atMs, amount: p.amount, type: "Paid to agent", method: p.method, reference: p.reference, note: p.note }))
        .sort((a, b) => b.atMs - a.atMs),
    [agentPayments],
  );

  const rows = (view === "received" ? received : paid).filter((r) => {
    if (agentFilter && r.agentId !== agentFilter) return false;
    if (!query) return true;
    const q = query.toLowerCase();
    return [nameOf.get(r.agentId) ?? "", r.method, r.reference, r.note, r.type].some((t) => t.toLowerCase().includes(q));
  });

  const sum = (list: Row[]) => list.reduce((t, r) => t + r.amount, 0);
  const settlements = received.filter((r) => r.type === "Settlement");
  const upFront = received.filter((r) => r.type === "Paid up front");

  function save() {
    recordAgentPayout({
      agentId: form.agentId,
      amount: Number(form.amount),
      method: form.method,
      reference: form.reference,
      note: form.note,
      atMs: form.date ? new Date(`${form.date}T12:00:00`).getTime() : Date.now(),
    });
    if (form.agentId && Number(form.amount) > 0) {
      setAdding(false);
      setForm({ agentId: "", amount: "", method: "Mobile Money", reference: "", note: "", date: today() });
    }
  }

  const input = "h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-focus";

  return (
    <PaymentTabs active="agents">
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Figure label="Settlements received" value={money(sum(settlements))} tip="End-of-month payments from agents for vouchers you gave them to sell. Record these on the agent's page." />
        <Figure label="Paid up front" value={money(sum(upFront))} tip="Agents paying into their wallet before they buy vouchers (approved top-ups and credits you added)." />
        <Figure label="Received in total" value={money(sum(received))} tone="good" />
        <Figure label="Paid to agents" value={money(sum(paid))} tip="Commission or anything else you have paid your agents." />
      </div>

      <article className="overflow-hidden rounded-2xl border border-line bg-surface" data-testid="agent-payments">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div className="inline-flex rounded-lg border border-line bg-soft p-1" role="radiogroup" aria-label="Direction">
            {([
              ["received", "Received from agents"],
              ["paid", "Paid to agents"],
            ] as const).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={view === k}
                data-testid={`agent-pay-${k}`}
                onClick={() => setView(k)}
                className={`rounded-md px-3 py-1.5 text-sm font-semibold ${view === k ? "bg-surface text-ink shadow-sm ring-1 ring-line" : "text-muted hover:text-ink"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select value={agentFilter} onChange={(e) => setAgentFilter(e.target.value)} className="h-9 rounded-lg border border-line bg-surface px-2 text-sm">
              <option value="">All agents</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" className="h-9 w-40 rounded-lg border border-line bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus" />
            </div>
            {view === "paid" && (
              <button
                type="button"
                data-testid="record-payout"
                onClick={() => setAdding((v) => !v)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-bold text-on-primary hover:bg-primary-hover"
              >
                <Plus size={15} />
                Record payment
              </button>
            )}
          </div>
        </div>

        {view === "paid" && adding && (
          <div className="grid gap-3 border-t border-line-soft bg-soft px-5 py-4 sm:grid-cols-3 lg:grid-cols-6" data-testid="payout-form">
            <select value={form.agentId} onChange={(e) => setForm({ ...form, agentId: e.target.value })} className={input} aria-label="Agent">
              <option value="">Choose agent</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <input type="number" min={0} step="0.01" placeholder="Amount" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={input} aria-label="Amount" />
            <select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })} className={input} aria-label="Paid with">
              {METHODS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
            <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={input} aria-label="Date" />
            <input placeholder="Reference or note" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={input} aria-label="Note" />
            <div className="flex gap-2">
              <button type="button" onClick={() => setAdding(false)} className="h-10 flex-1 rounded-lg border border-line text-sm font-semibold text-ink-2">
                Cancel
              </button>
              <button type="button" data-testid="payout-save" onClick={save} className="h-10 flex-1 rounded-lg bg-primary text-sm font-bold text-on-primary">
                Save
              </button>
            </div>
          </div>
        )}

        <div className="overflow-x-auto border-t border-line-soft">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th className="px-5 py-2.5 font-semibold">Date</th>
                <th className="px-5 py-2.5 font-semibold">Agent</th>
                <th className="px-5 py-2.5 font-semibold">Amount</th>
                <th className="px-5 py-2.5 font-semibold">
                  <span className="inline-flex items-center gap-1">
                    Type
                    {view === "received" && (
                      <InfoTip label="About types">
                        Settlement: paid at the end of the period for vouchers you gave them on trust. Paid up front: paid into their wallet before buying vouchers.
                      </InfoTip>
                    )}
                  </span>
                </th>
                <th className="px-5 py-2.5 font-semibold">Paid with</th>
                <th className="px-5 py-2.5 font-semibold">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap px-5 py-3 text-ink">{fmtDate(r.atMs)}</td>
                  <td className="px-5 py-3 font-semibold text-ink">{nameOf.get(r.agentId) ?? "Removed agent"}</td>
                  <td className="px-5 py-3 font-bold text-ink">{money(r.amount)}</td>
                  <td className="px-5 py-3">
                    <span className="rounded-full bg-soft px-2.5 py-0.5 text-xs font-semibold text-ink-2">{r.type}</span>
                  </td>
                  <td className="px-5 py-3 text-ink-2">{r.method}</td>
                  <td className="max-w-xs truncate px-5 py-3 text-xs text-muted" title={[r.reference, r.note].filter(Boolean).join(" · ")}>
                    {[r.reference, r.note].filter(Boolean).join(" · ") || "—"}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-sm text-faint">
                    {view === "received" ? "No payments from agents yet." : "No payments to agents yet. Use Record payment to add one."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </article>
    </PaymentTabs>
  );
}
