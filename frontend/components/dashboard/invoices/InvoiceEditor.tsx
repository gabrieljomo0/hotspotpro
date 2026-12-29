"use client";

// Make or change one invoice: the customer, the items (picked from the Shop or typed) and the total.

import { useCallback, useState, type FormEvent } from "react";
import { Plus, ShoppingBag, X } from "lucide-react";

import { Field, inputClass, textareaClass } from "@/components/dashboard/settings/SettingsFormControls";
import { invoiceCash, type InvoiceProfile, type OwnInvoice } from "@/lib/invoicePdf";
import { ShopPicker } from "./ShopPicker";

type Row = { key: number; item: string; qty: string; price: string };
let nextKey = 1;
const row = (item = "", qty = "1", price = ""): Row => ({ key: nextKey++, item, qty, price });
const amount = (r: Row) => Math.round((Number(r.qty) || 0) * (Number(r.price) || 0) * 100) / 100;
const today = () => new Date().toLocaleDateString("en-CA");
const cell = "h-11 w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus";

export function InvoiceEditor({ invoice, profile, onSaved, onCancel }: { invoice: OwnInvoice | null; profile: InvoiceProfile; onSaved: (i: OwnInvoice) => void; onCancel: () => void }) {
  const [form, setForm] = useState({ customer: invoice?.customer ?? "", phone: invoice?.phone ?? "", place: invoice?.place ?? "", date: invoice?.date ?? today(), discount: invoice?.discount ? String(invoice.discount) : "", note: invoice?.note ?? "" });
  const [rows, setRows] = useState<Row[]>(() => invoice?.lines.map((l) => row(l.item, String(l.qty), String(l.price))) ?? []);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (key: keyof typeof form, value: string) => setForm((f) => ({ ...f, [key]: value }));
  const change = (key: number, patch: Partial<Row>) => setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const closePicker = useCallback(() => setPicking(false), []);

  const sum = Math.round(rows.reduce((n, r) => n + amount(r), 0) * 100) / 100;
  const total = Math.max(0, Math.round((sum - (Number(form.discount) || 0)) * 100) / 100);

  function pick(name: string, price: number | null) {
    setRows((list) => {
      const there = list.find((r) => r.item === name);
      return there ? list.map((r) => (r === there ? { ...r, qty: String((Number(r.qty) || 0) + 1) } : r)) : [...list, row(name, "1", price === null ? "" : String(price))];
    });
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const unpriced = rows.find((r) => r.item.trim() && r.price.trim() === "");
    if (unpriced) return setError(`Type a price for ${unpriced.item.trim()}, or 0 if it is free.`);
    setBusy(true);
    setError("");
    try {
      const lines = rows.filter((r) => r.item.trim() || r.price).map(({ item, qty, price }) => ({ item, qty, price }));
      const r = await fetch("/api/business/invoices", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, id: invoice?.id, lines }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) onSaved(d.invoice);
      else setError(d.message ?? "Could not save.");
    } catch {
      setError("Could not reach the server.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="rounded-2xl border border-line bg-surface p-5 md:p-6" data-testid="invoice-editor">
      <h3 className="mb-5 text-lg font-bold">{invoice ? `Invoice ${invoice.number}` : "New invoice"}</h3>
      <div className="mb-5 flex items-center gap-4 rounded-xl bg-soft p-4" data-testid="invoice-from">
        {/* eslint-disable-next-line @next/next/no-img-element -- their own picture */}
        {profile.logo && <img src={profile.logo} alt="" className="h-12 max-w-28 shrink-0 object-contain" />}
        <div className="min-w-0 break-words text-sm">
          <p className="font-bold">{profile.business}</p>
          <p className="text-muted">{[profile.name === profile.business ? "" : profile.name, ...profile.phones, profile.email, profile.address].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Customer" required><input required maxLength={80} value={form.customer} onChange={(e) => set("customer", e.target.value)} className={inputClass} data-testid="invoice-customer" /></Field>
        <Field label="Phone"><input type="tel" maxLength={20} value={form.phone} onChange={(e) => set("phone", e.target.value)} className={inputClass} data-testid="invoice-phone" /></Field>
        <Field label="Place"><input maxLength={120} value={form.place} onChange={(e) => set("place", e.target.value)} className={inputClass} /></Field>
        <Field label="Date"><input type="date" value={form.date} onChange={(e) => set("date", e.target.value)} className={inputClass} /></Field>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <h4 className="font-bold">Items</h4>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setPicking(true)} data-testid="invoice-pick" className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover"><ShoppingBag size={15} /> Pick from Shop</button>
          <button type="button" onClick={() => setRows((l) => [...l, row()])} data-testid="invoice-type" className="inline-flex h-10 items-center gap-2 rounded-xl border border-line px-4 text-sm font-bold hover:bg-soft"><Plus size={15} /> Type an item</button>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="mt-3 rounded-xl bg-soft p-6 text-center text-sm text-muted">Nothing on it yet.</p>
      ) : (
        <div className="mt-3 divide-y divide-line-soft">
          {rows.map((r) => (
            <div key={r.key} data-testid="invoice-row" className="grid grid-cols-[4.5rem_1fr_2.25rem] items-center gap-2 py-3 sm:grid-cols-[1fr_5rem_8rem_9rem_2.25rem]">
              <input value={r.item} maxLength={160} onChange={(e) => change(r.key, { item: e.target.value })} placeholder="Item or work" aria-label="Item" className={`${cell} col-span-3 sm:col-span-1`} />
              <input type="number" inputMode="decimal" min="0" step="any" value={r.qty} onChange={(e) => change(r.key, { qty: e.target.value })} aria-label="How many" title="How many" className={cell} />
              <input type="number" inputMode="decimal" min="0" step="any" value={r.price} onChange={(e) => change(r.key, { price: e.target.value })} placeholder="Price" aria-label="Price" title="Price for one" className={cell} />
              <span className="order-last col-span-3 text-right text-sm font-semibold tabular-nums sm:order-none sm:col-span-1">{invoiceCash(amount(r), profile.currency)}</span>
              <button type="button" onClick={() => setRows((l) => l.filter((x) => x.key !== r.key))} aria-label={`Remove ${r.item || "item"}`} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-soft hover:text-red-600"><X size={16} /></button>
            </div>
          ))}
        </div>
      )}

      <div className="mt-5 grid gap-4 border-t border-line pt-5 md:grid-cols-[1fr_14rem_14rem] md:items-start">
        <Field label="Note"><textarea rows={2} maxLength={400} value={form.note} onChange={(e) => set("note", e.target.value)} placeholder="e.g. 50% before the work starts" className={textareaClass} /></Field>
        <Field label={`Discount (${profile.currency})`}><input type="number" inputMode="decimal" min="0" step="any" value={form.discount} onChange={(e) => set("discount", e.target.value)} className={inputClass} data-testid="invoice-discount" /></Field>
        <div className="md:text-right"><span className="mb-2 block text-sm font-semibold text-ink-2">Total</span><p className="text-2xl font-black tabular-nums" data-testid="invoice-total">{invoiceCash(total, profile.currency)}</p></div>
      </div>
      {error && <p role="alert" className="mt-4 text-sm font-semibold text-[#b91c1c]" data-testid="invoice-error">{error}</p>}
      <div className="mt-5 flex gap-2">
        <button type="submit" disabled={busy} data-testid="invoice-save" className="h-11 rounded-xl bg-primary px-6 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-60">{busy ? "Saving…" : "Save invoice"}</button>
        <button type="button" onClick={onCancel} className="h-11 rounded-xl border border-line px-5 text-sm font-bold">Cancel</button>
      </div>
      {picking && <ShopPicker currency={profile.currency} countOf={(name) => Number(rows.find((r) => r.item === name)?.qty) || 0} onPick={pick} onClose={closePicker} />}
    </form>
  );
}
