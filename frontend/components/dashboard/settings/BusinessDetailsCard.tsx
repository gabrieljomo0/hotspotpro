"use client";

// Settings → General → Your business. The details customers and agents see, and where they are used. Saving the name also renames the business everywhere on the server
// (the business list in super admin and the account), not only on this dashboard.

import type { VoucherName } from "../shared/types";
import { VOUCHER_NAMES } from "../vouchers/voucherNames";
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
  const showContact = branding.showContactOnPortal !== false;
  const voucherName: VoucherName = branding.voucherName ?? (branding.showNameOnVouchers === false ? "none" : "router");
  const [ownName, setOwnName] = useState(branding.voucherOwnName ?? "");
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

  const uses = [
    ...(voucherName === "business" ? [{ icon: Printer, text: "Printed vouchers" }] : []),
    { icon: Send, text: "Start of texts, if no sender name is set" },
    ...(showContact ? [{ icon: Router, text: "Login pages without their own" }] : []),
    { icon: Users, text: "Agents' voucher alerts and emails" },
  ];

  return (
    <article className="rounded-2xl border border-line bg-surface p-6 shadow-sm" data-testid="business-details">
      <h3 className="flex items-center gap-2 text-lg font-bold text-ink">
        <Store size={18} /> Your business
        <InfoTip label="About these details">
          The business that owns this account. Routers and sites keep their own names. A router&apos;s login page can show its own name and contacts
          (each router → Captive Portal); these are used wherever a router hasn&apos;t set its own.
        </InfoTip>
      </h3>
      <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <label className="block">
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
        <label className="block">
          <span className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink-2"><Mail size={14} /> Support email</span>
          <input type="email" value={form.supportEmail} onChange={(e) => set("supportEmail", e.target.value)} placeholder="help@yourwifi.com" className={input} />
        </label>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
      <label className="flex w-fit flex-wrap items-center gap-3">
        <span className="flex items-center gap-1.5 text-sm font-semibold text-ink-2">
          Name on printed vouchers
          <InfoTip label="About the name on vouchers">
            The name of the router the vouchers are for, unless you choose another. Vouchers good on several routers carry the name of their site, or
            your business name. You can still change it each time you print.
          </InfoTip>
        </span>
        <select
          data-testid="voucher-name"
          value={voucherName}
          onChange={(e) => updateBranding({ voucherName: e.target.value as VoucherName, showNameOnVouchers: e.target.value !== "none" })}
          className="h-10 rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink outline-none focus:border-focus"
        >
          {VOUCHER_NAMES.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
        </select>
      </label>
      {voucherName === "own" && (
        <input data-testid="voucher-own-name" aria-label="Custom name on printed vouchers" value={ownName} maxLength={48} placeholder="Type the name to print"
          onChange={(e) => setOwnName(e.target.value)}
          onBlur={() => { if (ownName.trim() !== (branding.voucherOwnName ?? "")) updateBranding({ voucherOwnName: ownName.trim() }); }}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
          className="h-10 w-64 max-w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus" />
      )}
      </div>
      <label className="mt-3 flex w-fit cursor-pointer items-center gap-3" data-testid="business-contact-on-portal">
        <button
          type="button"
          role="switch"
          aria-checked={showContact}
          aria-label="Show the support number on the login page"
          onClick={() => {
            updateBranding({ showContactOnPortal: !showContact });
            showToast(showContact ? "Your contacts are off the login page." : "Your contacts will show on the login page.");
          }}
          className={`relative h-6 w-11 shrink-0 rounded-full transition ${showContact ? "bg-primary" : "bg-line"}`}
        >
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${showContact ? "left-[22px]" : "left-0.5"}`} />
        </button>
        <span className="flex items-center gap-1.5 text-sm font-semibold text-ink-2">
          Show the support phone, WhatsApp and email on the login page
          <InfoTip label="About your contacts on the login page">If your subscription runs out and the Wi-Fi locks, customers are always told who to call: your support number, or the number on your account when there is none.</InfoTip>
        </span>
      </label>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-faint">Used on</span>
        {uses.map((u) => (
          <span key={u.text} className="inline-flex items-center gap-1.5 rounded-full bg-soft px-3 py-1 text-xs text-ink-2">
            <u.icon size={13} className="text-muted" /> {u.text}
          </span>
        ))}
        <span className="flex-1" />
        <button type="button" disabled={!dirty} onClick={() => setForm(pick())} className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-ink-2 disabled:opacity-40">
          Cancel
        </button>
        <button type="button" data-testid="business-save" disabled={!dirty} onClick={() => void save()} className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary disabled:opacity-40">
          Save
        </button>
      </div>
    </article>
  );
}
