"use client";

// The details on top of every invoice: filled in once.

import { useState, type FormEvent } from "react";

import { compressImage } from "@/components/portal/compressImage";
import { Field, inputClass, textareaClass } from "@/components/dashboard/settings/SettingsFormControls";
import { CURRENCIES } from "@/components/dashboard/shared/currency";
import type { InvoiceProfile } from "@/lib/invoicePdf";

export function InvoiceDetails({ start, first, onSaved, onCancel }: { start: InvoiceProfile; first: boolean; onSaved: (p: InvoiceProfile) => void; onCancel: () => void }) {
  const [form, setForm] = useState<InvoiceProfile>({ ...start, phones: [start.phones[0] ?? "", start.phones[1] ?? ""] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = <K extends keyof InvoiceProfile>(key: K, value: InvoiceProfile[K]) => setForm((f) => ({ ...f, [key]: value }));

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/business/invoices", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) onSaved(d.profile);
      else setError(d.message ?? "Could not save.");
    } catch {
      setError("Could not reach the server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="rounded-2xl border border-line bg-surface p-5 md:p-6" data-testid="invoice-details">
      <h3 className="text-lg font-bold">Your details</h3>
      <p className="mb-5 text-sm text-muted">{first ? "Fill these in once. They go on top of every invoice you make." : "On top of every invoice you make."}</p>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Business name" required><input required maxLength={80} value={form.business} onChange={(e) => set("business", e.target.value)} className={inputClass} data-testid="details-business" /></Field>
        <Field label="Your name"><input maxLength={80} value={form.name} onChange={(e) => set("name", e.target.value)} className={inputClass} /></Field>
        <Field label="Phone number" required><input required type="tel" maxLength={20} value={form.phones[0]} onChange={(e) => set("phones", [e.target.value, form.phones[1]!])} className={inputClass} data-testid="details-phone" /></Field>
        <Field label="Second phone number"><input type="tel" maxLength={20} value={form.phones[1]} onChange={(e) => set("phones", [form.phones[0]!, e.target.value])} className={inputClass} /></Field>
        <Field label="Email"><input type="email" maxLength={120} value={form.email} onChange={(e) => set("email", e.target.value)} className={inputClass} /></Field>
        <Field label="Address or town"><input maxLength={160} value={form.address} onChange={(e) => set("address", e.target.value)} className={inputClass} /></Field>
        <Field label="Currency">
          <select value={form.currency} onChange={(e) => set("currency", e.target.value)} className={inputClass}>
            {[...new Set([form.currency, ...CURRENCIES.map((c) => c.code)])].map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <div>
          <span className="mb-2 block text-sm font-semibold text-ink-2">Logo</span>
          {form.logo ? (
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- their own picture */}
              <img src={form.logo} alt="Your logo" className="h-12 max-w-32 object-contain" />
              <button type="button" onClick={() => set("logo", "")} className="text-sm font-semibold text-red-600 hover:underline">Remove</button>
            </div>
          ) : (
            <input type="file" accept="image/*" aria-label="Logo" data-testid="details-logo" className="block w-full text-sm" onChange={async (e) => {
              const file = e.target.files?.[0];
              const small = file ? await compressImage(file, 400, 0.85) : null;
              if (small) set("logo", small);
              else if (file) setError("That picture could not be read. Use a JPG or PNG.");
            }} />
          )}
        </div>
        <div className="md:col-span-2">
          <Field label="How customers pay you"><textarea rows={2} maxLength={200} value={form.payTo} onChange={(e) => set("payTo", e.target.value)} placeholder="e.g. your MoMo number and name, or your bank account" className={textareaClass} /></Field>
        </div>
      </div>
      {error && <p role="alert" className="mt-4 text-sm font-semibold text-[#b91c1c]">{error}</p>}
      <div className="mt-5 flex gap-2">
        <button type="submit" disabled={busy} data-testid="details-save" className="h-11 rounded-xl bg-primary px-6 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-60">{busy ? "Saving…" : "Save"}</button>
        {!first && <button type="button" onClick={onCancel} className="h-11 rounded-xl border border-line px-5 text-sm font-bold">Cancel</button>}
      </div>
    </form>
  );
}
