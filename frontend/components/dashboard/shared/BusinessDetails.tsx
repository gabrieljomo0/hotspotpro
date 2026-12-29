"use client";

// People sign up with only an email or phone number. The few other details are asked in one pop-up as soon as they
// open their account; they fill it in to go on. Nothing else waits for it.

import { useEffect, useState, type FormEvent } from "react";

import { REGIONS } from "@/lib/regions";
import { useDashboard } from "../context/DashboardContext";
import { getCurrencySettings, isCurrencyCode, setCurrencySettings } from "./currency";
import { useMe } from "./useMe";

type Details = { name: string; businessName: string; country: string; location: string; email: string; phone: string; completedAt: string | null };

let known: Promise<Details | null> | null = null;
const load = () => (known ??= fetch("/api/business/profile", { cache: "no-store" }).then((r) => (r.ok ? (r.json() as Promise<Details>) : null)).catch(() => null).then((d) => { if (!d) known = null; return d; }));

function useDetails() {
  const [details, setDetails] = useState<Details | null>(null);
  useEffect(() => {
    let live = true;
    void load().then((d) => live && setDetails(d));
    return () => { live = false; };
  }, []);
  // If the check itself fails, nobody is stopped.
  return { details, missing: !!details && !details.completedAt, done: (d: Details) => { known = Promise.resolve(d); setDetails(d); } };
}

const input = "mt-1 h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-sm text-ink outline-none focus:border-focus";

function DetailsForm({ start, onDone }: { start: Details; onDone: (d: Details) => void }) {
  const { updateBranding } = useDashboard();
  const [form, setForm] = useState({
    name: start.name,
    businessName: start.businessName === "HotspotPro" ? "" : start.businessName,
    country: start.country, location: start.location, email: start.email, phone: start.phone,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function save(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const r = await fetch("/api/business/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, email: form.email.trim() || undefined, phone: form.phone.trim() || undefined }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.message || "Could not save. Try again.");
      updateBranding({ businessName: form.businessName.trim() });
      // Prices in the money of their country, unless they already picked a currency.
      const money = REGIONS.find((x) => x.country === form.country)?.currency;
      if (money && isCurrencyCode(money) && getCurrencySettings().mode !== "manual") setCurrencySettings({ code: money, mode: "manual" });
      onDone(data as Details);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const label = "block text-sm text-ink-2";
  return (
    <form onSubmit={save} role="dialog" aria-label="Finish your details" data-testid="business-details-form" className="w-full max-w-lg rounded-2xl border border-line bg-surface p-5 text-ink shadow-xl sm:p-6">
      <h2 className="text-xl font-black">Finish your details</h2>
      <p className="mt-1 text-sm text-muted">One last step and your account is complete.</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className={label}>Your name<input required minLength={2} maxLength={60} autoComplete="name" value={form.name} onChange={set("name")} data-testid="details-name" className={input} /></label>
        <label className={label}>Business name<input required minLength={2} maxLength={60} autoComplete="organization" placeholder="e.g. FastNet WiFi" value={form.businessName} onChange={set("businessName")} data-testid="details-business" className={input} /></label>
        <label className={label}>Country
          <select required value={form.country} onChange={set("country")} data-testid="details-country" className={input}>
            <option value="">Choose…</option>
            {REGIONS.map((r) => <option key={r.country} value={r.country}>{r.country}</option>)}
          </select>
        </label>
        <label className={label}>Town or area<input required minLength={2} maxLength={120} placeholder="e.g. Kumasi, Adum" value={form.location} onChange={set("location")} data-testid="details-town" className={input} /></label>
        {!start.phone && <label className={`${label} sm:col-span-2`}>Phone number (WhatsApp, optional)<input type="tel" autoComplete="tel" value={form.phone} onChange={set("phone")} data-testid="details-phone" className={input} /></label>}
        {!start.email && <label className={`${label} sm:col-span-2`}>Email (optional)<input type="email" autoComplete="email" value={form.email} onChange={set("email")} data-testid="details-email" className={input} /></label>}
      </div>
      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button type="submit" disabled={saving} data-testid="details-save" className="mt-5 h-11 w-full rounded-xl bg-primary text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-60">{saving ? "Saving…" : "Save and continue"}</button>
    </form>
  );
}

/** Shown to the owner until it is filled in: not to the super admin, an installer or a system user looking in. */
export function DetailsPopup() {
  const me = useMe();
  const { details, missing, done } = useDetails();
  if (!missing || !details || !me || me.super || me.viewing || me.installer || me.installerView || me.staff) return null;
  return (
    <div className="fixed inset-0 z-[105] overflow-y-auto bg-slate-950/60 print:hidden">
      <div className="flex min-h-full items-center justify-center p-4"><DetailsForm start={details} onDone={done} /></div>
    </div>
  );
}
