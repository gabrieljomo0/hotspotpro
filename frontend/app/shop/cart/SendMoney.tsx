"use client";

// An order paid by sending the money: how much, to which MoMo number or bank account, and then the transaction ID.
// The shop looks for the money and marks the order paid. Opened after ordering, and again from My shop account (?send=<id>).

import { useEffect, useState } from "react";
import { Check, CheckCircle2, Copy, Loader2 } from "lucide-react";

import { money } from "../shopCart";
import { SendInvoice } from "./SendInvoice";

export type Transfer = {
  id: string; number: string; total: number; currency: string; way: "momo" | "bank"; reference?: string;
  to?: { network?: string; number?: string; bank?: string; account?: string; name: string };
  state: "waiting" | "checking" | "missing" | "paid" | "cancelled";
};
type Answer = { transfer?: Transfer; whatsapp?: string; message?: string };

function Line({ label, value, copy }: { label: string; value: string; copy?: string }) {
  const [done, setDone] = useState(false);
  return (
    <li className="flex items-center justify-between gap-3 px-4 py-3">
      <span className="min-w-0"><span className="block text-xs text-muted">{label}</span><strong className="break-words">{value}</strong></span>
      {copy && (
        <button type="button" aria-label={`Copy: ${label}`} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line-strong px-3 py-2 text-xs font-bold hover:bg-soft"
          onClick={() => void navigator.clipboard?.writeText(copy).then(() => { setDone(true); window.setTimeout(() => setDone(false), 1500); }).catch(() => undefined)}>
          {done ? <Check size={14} /> : <Copy size={14} />} {done ? "Copied" : "Copy"}
        </button>
      )}
    </li>
  );
}

export function SendMoney({ id, start }: { id: string; start?: Transfer }) {
  const [t, setT] = useState<Transfer | undefined>(start);
  const [whatsapp, setWhatsapp] = useState("");
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const state = t?.state;

  // The page asks again while the shop is looking for the money.
  useEffect(() => {
    if (t && state !== "checking") return;
    let stop = false;
    const look = () => fetch(`/api/shop/order/transfer?id=${encodeURIComponent(id)}`, { cache: "no-store" })
      .then(async (r) => {
        const d = (await r.json().catch(() => ({}))) as Answer;
        if (stop) return;
        if (d.transfer) { setT(d.transfer); setWhatsapp(d.whatsapp ?? ""); } else if (!t) setError(r.status === 404 ? "This order was not made in this browser. Open it in the browser you ordered with." : d.message || "Could not open the order. Try again.");
      })
      .catch(() => { if (!stop && !t) setError("Could not reach the server. Check your connection and try again."); });
    if (!t) void look();
    const timer = window.setInterval(look, 30_000);
    return () => { stop = true; window.clearInterval(timer); };
  }, [id, t, state]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const r = await fetch("/api/shop/order/transfer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, reference: ref }) });
      const d = (await r.json().catch(() => ({}))) as Answer;
      if (!r.ok || !d.transfer) setError(d.message || "Something went wrong. Try again.");
      else { setT(d.transfer); setWhatsapp(d.whatsapp ?? ""); window.scrollTo({ top: 0 }); }
    } catch { setError("Could not reach the server. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  if (!t) return error ? <p className="py-4 text-muted" role="alert">{error}</p> : <p className="flex items-center justify-center gap-2 py-4 text-muted"><Loader2 size={18} className="animate-spin" /> Opening your order…</p>;
  const cash = money(t.total, t.currency), momo = t.way === "momo";
  if (state === "paid") return (
    <div data-testid="send-paid"><CheckCircle2 size={44} className="mx-auto" style={{ color: "#16a34a" }} /><h1 className="mt-3 text-2xl font-black">Paid. Order {t.number} is confirmed</h1><p className="mt-2 text-muted">We have your {cash}. We will call you to arrange delivery.</p></div>
  );
  if (state === "cancelled") return <><h1 className="text-2xl font-black">Order {t.number} was cancelled</h1><p className="mt-2 text-muted">Please don&apos;t send money for it.</p></>;
  if (state === "checking") return (
    <div data-testid="send-checking">
      <CheckCircle2 size={44} className="mx-auto" style={{ color: "#16a34a" }} />
      <h1 className="mt-3 text-2xl font-black">Thank you. We are checking your payment</h1>
      <p className="mt-2 text-muted">Order {t.number}, {cash}, transaction ID <strong className="text-ink">{t.reference}</strong>. We call you when the money is in and send your order.</p>
      {whatsapp && <SendInvoice link={whatsapp} number={t.number} />}
      <button type="button" className="mt-4 text-sm font-semibold underline" onClick={() => { setRef(t.reference ?? ""); setT({ ...t, state: "waiting" }); }}>Correct the transaction ID</button>
    </div>
  );
  return (
    <div data-testid="send-money">
      <h1 className="text-2xl font-black">Send {cash} to finish</h1>
      <p className="mt-2 text-muted">Order {t.number} is saved. {t.to ? momo ? "Send the money from your own Mobile Money, then type the transaction ID here." : "Send the money from your bank, then type the transaction ID here." : "We will call you to arrange payment."}</p>
      {state === "missing" && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">We could not find a payment with ID {t.reference}. Check the ID, or call us.</p>}
      {t.to && (
        <>
          <ul className="mt-5 divide-y divide-line rounded-xl border border-line text-left text-sm">
            <Line label="Amount" value={cash} copy={t.total.toFixed(2)} />
            {momo ? <Line label={`${t.to.network} number`} value={t.to.number ?? ""} copy={t.to.number} /> : <Line label={`${t.to.bank} account number`} value={t.to.account ?? ""} copy={t.to.account} />}
            <Line label="Name you should see" value={t.to.name} />
            <Line label="Write as the reference" value={t.number} copy={t.number} />
          </ul>
          <form onSubmit={send} className="mt-5 text-left">
            <label className="text-sm font-semibold">Transaction ID
              <input value={ref} onChange={(e) => setRef(e.target.value)} required maxLength={40} autoComplete="off" placeholder="e.g. 1234567890" className="mt-1 h-12 w-full rounded-lg border border-line bg-surface px-4 text-base font-normal outline-none focus:border-focus" data-testid="send-reference" />
            </label>
            <button type="submit" disabled={busy} className="mt-3 h-12 w-full rounded-lg bg-primary text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-60" data-testid="send-done">{busy ? "Please wait…" : "I have sent it"}</button>
            <p className="mt-2 text-xs text-muted">The ID is in the message you get after sending. We never ask for your PIN.</p>
          </form>
          {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-left text-sm text-red-700" role="alert">{error}</p>}
        </>
      )}
    </div>
  );
}
