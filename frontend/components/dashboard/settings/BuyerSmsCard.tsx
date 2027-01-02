"use client";

// Settings → Messages & alerts → Texts to online buyers: what somebody who buys a voucher online is texted, and the
// sender name it comes from. A new name is a request to the super admin, who creates it at the SMS company first
// (backend server/buyerSms.ts). With the business's own SMS gateway no name is asked for: its own Sender ID is used.

import { useEffect, useState } from "react";
import { MessageCircleHeart } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { InfoTip } from "../shared/InfoTip";

type View = { message: string; name: string; status: "pending" | "approved" | "rejected" | null; live: string | null; own: boolean; first: string; max: number };
const input = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none focus:border-focus";
const TONE = { pending: "bg-amber-100 text-amber-800", approved: "bg-green-100 text-green-700", rejected: "bg-red-100 text-red-700" };

export function BuyerSmsCard() {
  const { showToast, branding } = useDashboard();
  const [saved, setSaved] = useState<View | null>(null);
  const [form, setForm] = useState({ name: "", message: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    fetch("/api/business/buyer-sms", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<View>) : null))
      .then((v) => { if (live && v) { setSaved(v); setForm({ name: v.name, message: v.message }); } })
      .catch(() => undefined);
    return () => { live = false; };
  }, []);
  if (!saved) return null;

  const { own, status, live } = saved;
  const asks = !own && form.name.trim() !== "" && (form.name.trim() !== saved.name || status === "rejected") && form.name.trim() !== live;
  const dirty = form.name.trim() !== saved.name || form.message.trim() !== saved.message || (!own && status === "rejected");
  const shop = branding.businessName || "Your WiFi";
  const preview = form.message.replaceAll("{code}", "4821").replaceAll("{package}", "1 Day").replaceAll("{business}", shop);
  const badge = own ? null : status === "pending" ? "Waiting for approval" : status === "approved" ? "Sending" : status === "rejected" ? "Not accepted" : null;

  async function save() {
    setBusy(true);
    setError("");
    const r = await fetch("/api/business/buyer-sms", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) }).catch(() => null);
    const v = (await r?.json().catch(() => null)) as (View & { message?: string }) | null;
    setBusy(false);
    if (!r?.ok || !v) return setError(v?.message ?? "Could not save. Try again.");
    setSaved(v);
    setForm({ name: v.name, message: v.message });
    showToast(v.status === "pending" && !v.own ? "Sent for approval. We will text you when the name is ready." : "Saved. New buyers get this text.");
  }

  return (
    <article className="rounded-2xl border border-line bg-surface p-6 shadow-sm" data-testid="buyer-sms">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-lg font-bold text-ink">
          <MessageCircleHeart size={18} /> Texts to online buyers
          <InfoTip label="How these texts work">
            Everyone who buys a voucher online gets their code by SMS. Write it in your own words and choose the name it comes from.
            {own ? " It goes out through your own SMS gateway, with your own Sender ID." : " The name must be registered first: when you save, HotspotPro gets your request, registers it and texts you. Until then buyers get the usual text."}
          </InfoTip>
        </h3>
        {badge && status && <span data-testid="buyer-sms-status" className={`rounded-full px-2.5 py-1 text-xs font-bold ${TONE[status]}`}>{badge}</span>}
      </div>

      <div className={`mt-4 grid gap-4 ${own ? "" : "md:grid-cols-[14rem_1fr]"}`}>
        {!own && (
          <label className="block">
            <span className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink-2">
              Sender name
              <InfoTip label="About the sender name">What buyers see as the sender, for example your business or site name. 3 to 11 letters or numbers, without signs.</InfoTip>
            </span>
            <input data-testid="buyer-sms-name" value={form.name} maxLength={11} placeholder="e.g. GREAT WIFI" onChange={(e) => setForm({ ...form, name: e.target.value })} className={input} />
          </label>
        )}
        <label className="block min-w-0">
          <span className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink-2">
            Message
            <InfoTip label="What you can put in the message">{"{code}"} becomes the voucher code and must stay in. {"{package}"} becomes the package and {"{business}"} your business name.</InfoTip>
          </span>
          <textarea data-testid="buyer-sms-message" value={form.message} maxLength={saved.max} rows={2} onChange={(e) => setForm({ ...form, message: e.target.value })} className={`${input} h-auto py-2.5`} />
        </label>
      </div>
      <p className="mt-2 break-words text-xs text-muted" data-testid="buyer-sms-preview">Buyers see: {preview}</p>
      {!own && status === "pending" && live && <p className="mt-1 text-xs text-muted">Texts still come from {live} until the new name is approved.</p>}
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-600">{error}</p>}

      <div className="mt-4 flex justify-end gap-2">
        {form.message !== saved.first && <button type="button" onClick={() => setForm({ ...form, message: saved.first })} className="mr-auto text-sm font-semibold text-ink-2 underline">Use the first wording</button>}
        <button type="button" data-testid="buyer-sms-save" disabled={busy || !dirty || (!own && !form.name.trim())} onClick={() => void save()} className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary disabled:opacity-40">
          {busy ? "Saving…" : asks ? "Save and ask for approval" : "Save"}
        </button>
      </div>
    </article>
  );
}
