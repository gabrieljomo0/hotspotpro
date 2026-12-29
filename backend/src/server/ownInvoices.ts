// Invoices a business (mostly an installer) makes for its own customers: its own name, logo and phone numbers on top.
// The details are filled in once and used on every invoice. Kept with the business's own data, never shown to others.

import crypto from "node:crypto";
import { CURRENCIES, region } from "./region";
import { DATA_IMAGE, MAX_DATA_IMAGE } from "./siteSettings";
import { getState, setState } from "./store";

export type InvoiceProfile = {
  business: string; name: string; phones: string[]; email: string; address: string;
  /** JPEG data URL, or empty. */
  logo: string;
  /** How customers pay: a MoMo number or bank account, as typed. */
  payTo: string;
  currency: string;
};
export type InvoiceLine = { item: string; qty: number; price: number };
export type OwnInvoice = {
  id: string; number: string; date: string; createdAt: string; updatedAt: string;
  customer: string; phone: string; place: string;
  lines: InvoiceLine[]; discount: number; total: number; note: string;
};
type Book = { profile: InvoiceProfile | null; seq: number; list: OwnInvoice[] };

const KEY = "ownInvoices";
const MAX = 2000, MAX_LINES = 100;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u0009\u000b-\u001f<>]/g, " ").trim().slice(0, max) : "");
const cents = (n: number) => Math.round(n * 100) / 100;
const isPhone = (p: string) => /^\+?[0-9][0-9 ()-]{6,19}$/.test(p);

export function invoiceBook(): Book {
  const v = (getState(KEY)?.value ?? {}) as Partial<Book>;
  return { profile: v.profile ?? null, seq: Number(v.seq) || 0, list: Array.isArray(v.list) ? v.list : [] };
}

export function saveInvoiceProfile(v: Record<string, unknown>, by: string): { error: string } | { ok: true } {
  const phones = (Array.isArray(v.phones) ? v.phones : []).map((p) => text(p, 20)).filter(Boolean).slice(0, 3);
  const email = text(v.email, 120), logo = typeof v.logo === "string" ? v.logo : "";
  const profile: InvoiceProfile = {
    business: text(v.business, 80), name: text(v.name, 80), phones, email, address: text(v.address, 160), logo, payTo: text(v.payTo, 200),
    currency: typeof v.currency === "string" && CURRENCIES.includes(v.currency) ? v.currency : region().currency,
  };
  if (!profile.business) return { error: "Enter your business name." };
  if (!phones.length) return { error: "Enter your phone number." };
  if (!phones.every(isPhone)) return { error: "One of the phone numbers does not look right." };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "That email does not look right." };
  if (logo && (!DATA_IMAGE.test(logo) || logo.length > MAX_DATA_IMAGE)) return { error: "That logo could not be used. Try a smaller JPG or PNG." };
  setState(KEY, { ...invoiceBook(), profile }, by);
  return { ok: true };
}

export function saveInvoice(v: Record<string, unknown>, by: string): { error: string } | { invoice: OwnInvoice } {
  const book = invoiceBook();
  if (!book.profile) return { error: "Fill in your details first." };
  const old = typeof v.id === "string" && v.id ? book.list.find((i) => i.id === v.id) : undefined;
  if (v.id && !old) return { error: "That invoice no longer exists." };
  if (!old && book.list.length >= MAX) return { error: "The list is full. Delete old invoices first." };
  const customer = text(v.customer, 80), phone = text(v.phone, 20);
  if (!customer) return { error: "Enter the customer's name." };
  if (phone && !isPhone(phone)) return { error: "The customer's phone number does not look right." };
  const lines: InvoiceLine[] = [];
  for (const raw of (Array.isArray(v.lines) ? v.lines : []).slice(0, MAX_LINES + 1) as Record<string, unknown>[]) {
    const item = text(raw?.item, 160), qty = Number(raw?.qty), price = raw?.price === "" || raw?.price === null ? NaN : Number(raw?.price);
    if (!item) return { error: "One of the items has no name." };
    if (!(qty > 0 && qty <= 100_000)) return { error: `Check how many of "${item}".` };
    if (!(price >= 0 && price <= 100_000_000)) return { error: `Enter the price of "${item}".` };
    lines.push({ item, qty: cents(qty), price: cents(price) });
  }
  if (!lines.length) return { error: "Add at least one item." };
  if (lines.length > MAX_LINES) return { error: `Up to ${MAX_LINES} items on one invoice.` };
  const sum = cents(lines.reduce((n, l) => n + cents(l.qty * l.price), 0));
  const discount = v.discount === "" || v.discount == null ? 0 : cents(Number(v.discount));
  if (!(discount >= 0 && discount <= sum)) return { error: "The discount cannot be more than the items." };
  const date = typeof v.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.date) && !Number.isNaN(Date.parse(v.date)) ? v.date : new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();
  const seq = old ? book.seq : book.seq + 1;
  const invoice: OwnInvoice = {
    id: old?.id ?? `inv_${crypto.randomBytes(6).toString("hex")}`, number: old?.number ?? `INV-${String(seq).padStart(4, "0")}`,
    date, createdAt: old?.createdAt ?? now, updatedAt: now, customer, phone, place: text(v.place, 120), lines, discount, total: cents(sum - discount), note: text(v.note, 400),
  };
  setState(KEY, { ...book, seq, list: old ? book.list.map((i) => (i.id === old.id ? invoice : i)) : [invoice, ...book.list] }, by);
  return { invoice };
}

export function deleteInvoice(id: string, by: string): boolean {
  const book = invoiceBook();
  if (!book.list.some((i) => i.id === id)) return false;
  setState(KEY, { ...book, list: book.list.filter((i) => i.id !== id) }, by);
  return true;
}
