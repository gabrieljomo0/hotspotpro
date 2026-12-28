"use client";

// After ordering with Mobile Money: the PIN message is on the buyer's phone. When it does not work out they can try
// again, use a card, or pay when it arrives. Opened again with ?pay=<order id>.

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { MomoPrompt, type Prompt } from "@/components/pay/MomoPrompt";
import { money } from "../shopCart";

type Seen = Prompt & { number?: string; total?: number; currency?: string; message?: string };
const PATH = "/api/shop/order/prompt";

export function PayPrompt({ id, number: n0, amount: a0, phone, start: s0, onPaid, onDelivery }: {
  id: string; number?: string; amount?: string; phone?: string; start?: Prompt; onPaid: (number: string, whatsapp?: string) => void; onDelivery: (order: unknown, whatsapp: string) => void;
}) {
  const [seen, setSeen] = useState<Seen | null>(s0 ? { ...s0, number: n0 } : null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const look = `${PATH}?id=${encodeURIComponent(id)}`;

  useEffect(() => {
    if (seen) return;
    let stop = false;
    fetch(look, { cache: "no-store" })
      .then(async (r) => { const d = (await r.json().catch(() => ({}))) as Seen; if (stop) return; if (r.ok) setSeen(d); else setError(r.status === 404 ? "This order was not made in this browser. Open it in the browser you ordered with." : d.message || "Could not open the order. Try again."); })
      .catch(() => { if (!stop) setError("Could not reach the server. Check your connection and try again."); });
    return () => { stop = true; };
  }, [seen, look]);

  async function other(action: "card" | "delivery") {
    setBusy(action); setError("");
    const r = await fetch(PATH, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, action }) }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as { payUrl?: string; order?: unknown; whatsapp?: string; message?: string } | undefined;
    if (r?.ok && d?.payUrl) { window.location.assign(d.payUrl); return; }
    setBusy("");
    if (r?.ok && d?.order) onDelivery(d.order, d.whatsapp ?? ""); else setError(d?.message || "Could not reach the server. Try again.");
  }

  const problem = error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>;
  if (!seen) return error ? <>{problem}</> : <p className="flex items-center justify-center gap-2 text-muted"><Loader2 size={18} className="animate-spin" /> Opening your order…</p>;
  const number = n0 ?? seen.number ?? "";
  const link = "text-sm font-semibold text-muted underline disabled:opacity-60";
  return (
    <>
      <p className="mb-4 text-xs font-semibold text-muted">Order {number}</p>
      <MomoPrompt url={PATH} look={look} body={(v) => ({ id, action: "otp" in v ? "code" : "send", ...v })} amount={a0 ?? money(seen.total ?? 0, seen.currency)} phone={phone} start={seen} onPaid={(p) => onPaid(number, p.whatsapp)}>
        <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 pt-1">
          <button type="button" className={link} disabled={!!busy} onClick={() => void other("card")} data-testid="prompt-card">{busy === "card" ? "Opening…" : "Pay with a card"}</button>
          <button type="button" className={link} disabled={!!busy} onClick={() => void other("delivery")} data-testid="prompt-delivery">{busy === "delivery" ? "Please wait…" : "Pay when it arrives"}</button>
        </div>
      </MomoPrompt>
      {problem}
    </>
  );
}
