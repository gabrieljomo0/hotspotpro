"use client";

// The shop account: a name and a phone number, asked once before someone sees Hotspot Plan, makes an invoice or
// orders. It has no password and is not a HotspotPro business account.

import { useEffect, useState } from "react";
import { UserRound } from "lucide-react";

export type Reach = "both" | "sms" | "whatsapp";
export type Shopper = { name: string; phone: string; reach: Reach; offers: boolean };
export type Done = { kind: "order" | "invoice"; number: string; at: string; total: number; currency: string; status: string; payId?: string };
type Answer = { customer: Shopper | null; history: Done[] };

/** undefined while it is being looked up, null when this browser has no account. */
export function useShopper() {
  const [answer, setAnswer] = useState<Answer | undefined>(undefined);
  useEffect(() => {
    let stop = false;
    fetch("/api/shop/account", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Answer | null) => { if (!stop) setAnswer(d ?? { customer: null, history: [] }); })
      .catch(() => { if (!stop) setAnswer({ customer: null, history: [] }); });
    return () => { stop = true; };
  }, []);
  return { shopper: answer ? answer.customer : undefined, history: answer?.history ?? [], setAnswer };
}

const field = "mt-1 h-12 w-full rounded-lg border border-line bg-surface px-4 text-base font-normal text-ink outline-none focus:border-focus";
const REACH: { id: Reach; label: string }[] = [{ id: "both", label: "SMS and WhatsApp" }, { id: "sms", label: "SMS" }, { id: "whatsapp", label: "WhatsApp" }];

export function ShopAccountForm({ start, title, hint, button, onDone }: { start?: Shopper; title: string; hint: string; button: string; onDone: (a: Answer) => void }) {
  const [d, setD] = useState<Shopper>(start ?? { name: "", phone: "", reach: "both", offers: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/shop/account", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(d) });
      const a = (await r.json().catch(() => ({}))) as Partial<Answer> & { message?: string };
      if (!r.ok || !a.customer) setError(a.message || "Something went wrong. Try again.");
      else onDone({ customer: a.customer, history: a.history ?? [] });
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="h-fit w-full rounded-2xl border border-line bg-surface p-5 text-ink sm:p-6" data-testid="shop-account-form">
      <h2 className="flex items-center gap-2 text-xl font-black"><UserRound size={20} /> {title}</h2>
      <p className="mt-1 text-sm text-muted">{hint}</p>
      <div className="mt-4 grid gap-4">
        <label className="text-sm font-semibold">Your name
          <input className={field} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} required maxLength={80} autoComplete="name" data-testid="shop-account-name" />
        </label>
        <label className="text-sm font-semibold">Phone number
          <input type="tel" className={field} value={d.phone} onChange={(e) => setD({ ...d, phone: e.target.value })} required maxLength={24} autoComplete="tel" placeholder="0244 123 456 or +234…" data-testid="shop-account-phone" />
        </label>
        <fieldset>
          <legend className="text-sm font-semibold">Send my invoices and order news by</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {REACH.map((r) => (
              <button key={r.id} type="button" aria-pressed={d.reach === r.id} onClick={() => setD({ ...d, reach: r.id })} data-testid={`shop-account-${r.id}`}
                className={`rounded-full border px-4 py-2 text-sm font-semibold ${d.reach === r.id ? "border-primary bg-tint ring-1 ring-primary" : "border-line bg-surface hover:bg-soft"}`}>{r.label}</button>
            ))}
          </div>
        </fieldset>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-primary)]" checked={d.offers} onChange={(e) => setD({ ...d, offers: e.target.checked })} data-testid="shop-account-offers" />
          <span>Also send me offers and reminders. <span className="text-muted">Optional, you can stop it any time in your shop account.</span></span>
        </label>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button type="submit" disabled={busy} className="h-12 rounded-lg bg-primary text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-60" data-testid="shop-account-save">{busy ? "Please wait…" : button}</button>
      </div>
    </form>
  );
}
