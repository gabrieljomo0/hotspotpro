"use client";

// Settings → General → Your business. The details customers and agents see, with a live card showing
// exactly where each one ends up. Saving the name also renames the business everywhere on the server
// (the business list in super admin and the account), not only on this dashboard.

import { useState } from "react";
import { Mail, MessageCircle, Phone, Printer, Router, Send, Store, Users } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { InfoTip } from "../shared/InfoTip";

const input = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus";

export function BusinessDetailsCard() {
  const { branding, updateBranding, showToast } = useDashboard();
  const pick = () => ({
    businessName: branding.businessName,
    supportNumber: branding.supportNumber,
    whatsappNumber: branding.whatsappNumber,
    supportEmail: branding.supportEmail,
  });
  const [form, setForm] = useState(pick);
  const saved = pick();
  const dirty = (Object.keys(form) as (keyof typeof form)[]).some((k) => (form[k] ?? "").trim() !== (saved[k] ?? "").trim());
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    const next = { ...form, businessName: form.businessName.trim(), supportNumber: form.supportNumber.trim(), whatsappNumber: form.whatsappNumber.trim(), supportEmail: form.supportEmail.trim() };
    if (next.businessName.length < 2) {
      showToast("Enter your business name.");
      return;
    }
    updateBranding(next);
    // The same name on the account and in super admin's business list (needs the business profile done).
    if (next.businessName !== saved.businessName) {
      const profile = await fetch("/api/business/profile", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      if (profile?.country && (profile.location ?? "").length >= 2) {
        await fetch("/api/business/profile", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ businessName: next.businessName, country: profile.country, location: profile.location }),
        }).catch(() => null);
      }
    }
  }

  const name = form.businessName.trim() || "Your business";
  const uses = [
    { icon: Printer, text: "Printed vouchers (yours and your agents')" },
    { icon: Send, text: "SMS sender name, when you haven't set one" },
    { icon: Router, text: "Each router's login page, unless that router sets its own" },
    { icon: Users, text: "Agents' voucher alerts and emails" },
  ];

  return (
    <section className="grid gap-5 lg:grid-cols-[1.35fr_1fr]" data-testid="business-details">
      <article className="rounded-2xl border border-line bg-surface p-6 shadow-sm md:p-7">
        <h3 className="flex items-center gap-2 text-lg font-bold text-ink">
          <Store size={18} /> Your business
          <InfoTip label="About these details">
            The business that owns this account. Routers and sites keep their own names. A router&apos;s login page can show its own name and contacts
            (each router → Captive Portal); these are used wherever a router hasn&apos;t set its own.
          </InfoTip>
        </h3>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="mb-1.5 block text-sm font-semibold text-ink-2">Business name</span>
            <input data-testid="business-name" value={form.businessName} onChange={(e) => set("businessName", e.target.value)} maxLength={60} className={input} />
          </label>
          <label className="block">
            <span className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink-2"><Phone size={14} /> Support phone</span>
            <input value={form.supportNumber} onChange={(e) => set("supportNumber", e.target.value)} placeholder="024 000 0000" className={input} />
          </label>
          <label className="block">
            <span className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink-2"><MessageCircle size={14} /> WhatsApp</span>
            <input value={form.whatsappNumber} onChange={(e) => set("whatsappNumber", e.target.value)} placeholder="+233 24 000 0000" className={input} />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink-2"><Mail size={14} /> Support email</span>
            <input type="email" value={form.supportEmail} onChange={(e) => set("supportEmail", e.target.value)} placeholder="help@yourwifi.com" className={input} />
          </label>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" disabled={!dirty} onClick={() => setForm(pick())} className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-ink-2 disabled:opacity-40">
            Cancel
          </button>
          <button type="button" data-testid="business-save" disabled={!dirty} onClick={() => void save()} className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary disabled:opacity-40">
            Save
          </button>
        </div>
      </article>

      <aside className="flex flex-col gap-4 rounded-2xl border border-line bg-soft-2 p-6" data-testid="business-preview">
        <p className="text-xs font-bold uppercase tracking-wider text-faint">What customers see</p>
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="text-base font-black text-ink">{name}</p>
          <div className="mt-2 space-y-1 text-sm text-muted">
            {form.supportNumber.trim() && <p className="flex items-center gap-2"><Phone size={13} /> {form.supportNumber}</p>}
            {form.whatsappNumber.trim() && <p className="flex items-center gap-2"><MessageCircle size={13} /> {form.whatsappNumber}</p>}
            {form.supportEmail.trim() && <p className="flex items-center gap-2"><Mail size={13} /> {form.supportEmail}</p>}
            {!form.supportNumber.trim() && !form.whatsappNumber.trim() && !form.supportEmail.trim() && <p>No contact details yet.</p>}
          </div>
        </div>
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-faint">Used on</p>
          <ul className="space-y-2 text-sm text-ink-2">
            {uses.map((u) => (
              <li key={u.text} className="flex items-start gap-2">
                <u.icon size={15} className="mt-0.5 shrink-0 text-muted" /> {u.text}
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </section>
  );
}
