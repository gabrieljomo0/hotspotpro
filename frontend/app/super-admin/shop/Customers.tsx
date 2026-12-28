"use client";

// Super admin → Shop → Customers: everyone with a shop account, what they ordered or invoiced last, and texting
// them about it or, when they agreed, with an offer. WhatsApp opens with the message written, one person at a time.

import Link from "next/link";
import { useMemo, useState } from "react";
import { MessageCircle, Send, Trash2 } from "lucide-react";

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { dayText } from "@/lib/dates";
import { ContactTools, plural } from "../ContactTools";
import { Loading, api, intlDigits, primaryButton, quietButton, useApi } from "../ui";

type Customer = {
  id: string; name: string; phone: string; createdAt: string; reach: "both" | "sms" | "whatsapp"; offers: boolean; lastTextAt?: string;
  orders: number; invoices: number; last: { kind: "order" | "invoice"; number: string; at: string; total: number; currency: string; status: string } | null;
};
type Kind = "invoice" | "offer";
const REACH = { both: "SMS and WhatsApp", sms: "SMS", whatsapp: "WhatsApp" };
const FILTERS: [string, string, (c: Customer) => boolean][] = [
  ["all", "Everyone", () => true],
  ["invoice", "Made an invoice", (c) => c.invoices > 0],
  ["order", "Ordered", (c) => c.orders > 0],
  ["none", "Nothing yet", (c) => !c.last],
  ["offers", "Agreed to offers", (c) => c.offers],
];
const START: Record<Kind, string> = { invoice: "Hello {name}, this is about {number} of {total}. Shall we go ahead? Reply or call us.", offer: "" };
const fill = (text: string, c: Customer) => text.replace(/\{name\}/g, () => c.name.split(" ")[0]).replace(/\{number\}/g, () => c.last?.number ?? "").replace(/\{total\}/g, () => (!c.last ? "" : c.last.total > 0 ? `${c.last.currency} ${c.last.total.toFixed(2)}` : "your own hotspot setup"));
const STEP = 50;

export function Customers({ query, cash }: { query: string; cash: (n: number, currency?: string) => string }) {
  const { data, error, reload } = useApi<{ smsReady: boolean; customers: Customer[] }>("/api/super/shop-customers", 60000);
  const [only, setOnly] = useState("all");
  const [ticked, setTicked] = useState<string[]>([]);
  const [kind, setKind] = useState<Kind>("invoice");
  const [words, setWords] = useState(START);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [limit, setLimit] = useState(STEP);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase(), test = FILTERS.find((f) => f[0] === only)![2];
    return (data?.customers ?? []).filter((c) => test(c) && (!q || `${c.name} ${c.phone} ${c.last?.number ?? ""}`.toLowerCase().includes(q)));
  }, [data, only, query]);
  if (!data) return <Loading error={error} />;

  const message = words[kind];
  const may = (c: Customer) => (kind === "offer" ? c.offers : !!c.last);
  const chosen = rows.filter((c) => ticked.includes(c.id));
  const go = chosen.filter((c) => may(c) && c.reach !== "whatsapp");
  const left = chosen.length - go.length;

  async function post(body: Record<string, unknown>, done: string) {
    setNote("");
    try { await api("/api/super/shop-customers", { method: "POST", body: JSON.stringify(body) }); setNote(done); await reload(); }
    catch (e) { setNote((e as Error).message); }
  }
  async function send() {
    setBusy(true);
    let sent = 0, failed = 0;
    try {
      for (let i = 0; i < go.length; i += 50) {
        const r = await api<{ sent: number; failed: number }>("/api/super/shop-customers", { method: "POST", body: JSON.stringify({ action: "text", kind, message, ids: go.slice(i, i + 50).map((c) => c.id) }) });
        sent += r.sent; failed += r.failed;
        setNote(`Sent ${sent} of ${go.length}…`);
      }
      setNote(`Sent to ${sent}.${failed ? ` ${failed} failed: check your SMS credit in Message setup.` : ""}`);
      setTicked([]);
    } catch (e) {
      setNote(`${sent ? `Sent to ${sent}, then it stopped. ` : ""}${(e as Error).message}`);
    }
    setBusy(false);
    await reload();
  }

  return (
    <div data-testid="shop-customers">
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map(([id, name, test]) => (
          <button key={id} type="button" aria-pressed={only === id} onClick={() => setOnly(id)} data-testid={`customers-${id}`}
            className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${only === id ? "border-primary bg-tint ring-1 ring-primary" : "border-line bg-surface"}`}>
            {name} ({data.customers.filter(test).length})
          </button>
        ))}
      </div>

      <section className="mb-4 rounded-2xl border border-line bg-surface p-4 text-sm" data-testid="customers-message">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex items-center gap-1.5 font-bold text-ink">Send a message <InfoTip>Tick the people below, write the message and send it as SMS, or press WhatsApp beside one person to open the chat with the message written. {"{name}"}, {"{number}"} and {"{total}"} become that person&apos;s name and the number and amount of their last invoice or order. Offers go only to those who agreed to them. Texts use your own SMS credit.</InfoTip></h2>
          {([["invoice", "About their invoice or order"], ["offer", "Offer or reminder"]] as const).map(([id, name]) => (
            <button key={id} type="button" aria-pressed={kind === id} onClick={() => setKind(id)} data-testid={`message-${id}`}
              className={`rounded-full border px-3 py-1.5 font-semibold ${kind === id ? "border-primary bg-tint ring-1 ring-primary" : "border-line bg-surface"}`}>{name}</button>
          ))}
          {!data.smsReady && <Link href="/super-admin/message-setup" className="font-semibold text-ink underline">SMS is not connected yet. Set it up</Link>}
        </div>
        <textarea value={message} onChange={(e) => setWords((w) => ({ ...w, [kind]: e.target.value }))} maxLength={300} rows={3} aria-label="Message" placeholder={kind === "offer" ? "e.g. Hello {name}, routers are 10% off this week." : ""}
          className="mt-3 w-full rounded-lg border border-line bg-surface px-3 py-2 text-base text-ink outline-none focus:border-focus sm:text-sm" data-testid="message-text" />
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button type="button" disabled={busy || !go.length || message.trim().length < 5 || !data.smsReady} data-testid="message-send" className={`${primaryButton} inline-flex items-center gap-1.5`}
            onClick={() => confirmThen(`Send this SMS to ${plural(go.length, "person").replace("persons", "people")}? It uses your SMS credit.`, "Send it", () => send())}><Send size={14} /> {busy ? "Sending…" : `Send SMS to ${go.length}`}</button>
          {!chosen.length && <span className="text-muted">Tick people below first.</span>}
          {left > 0 && <span className="text-muted">{left} left out: {kind === "offer" ? "did not agree to offers, or want WhatsApp only" : "no invoice or order, or want WhatsApp only"}.</span>}
          {note && <span role="status" className="font-semibold text-ink">{note}</span>}
        </div>
      </section>

      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <label className="flex items-center gap-2 font-semibold"><input type="checkbox" className="h-5 w-5" checked={rows.length > 0 && chosen.length === rows.length} onChange={(e) => setTicked(e.target.checked ? rows.map((c) => c.id) : [])} data-testid="customers-tick-all" /> Tick all {rows.length}</label>
        {rows.length > 0 && <ContactTools title="Shop customers" people={rows.map((c) => ({ name: c.name, phone: c.phone, email: "", type: "Shop customer", business: "", joinedAt: c.createdAt }))} />}
      </div>

      {!rows.length && <p className="rounded-2xl border border-dashed border-line bg-surface px-5 py-12 text-center text-sm text-muted">{data.customers.length ? "No one matches." : "No shop accounts yet. People get one when they make an invoice, open Hotspot Plan or order."}</p>}
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2">
        {rows.slice(0, limit).map((c) => (
          <li key={c.id} className="flex gap-3 rounded-2xl border border-line bg-surface p-4 text-sm" data-testid="shop-customer">
            <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" aria-label={`Tick ${c.name}`} checked={ticked.includes(c.id)} onChange={() => setTicked((t) => (t.includes(c.id) ? t.filter((x) => x !== c.id) : [...t, c.id]))} />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3"><strong className="text-base text-ink [overflow-wrap:anywhere]">{c.name}</strong><a href={`tel:${c.phone}`} className="font-mono underline">{c.phone}</a></p>
              <p className="mt-1 text-ink-2">{c.last ? <>{plural(c.orders, "order")}, {plural(c.invoices, "invoice")}. Last: <strong>{c.last.number}</strong>, {c.last.total > 0 ? cash(c.last.total, c.last.currency) : "price on request"}, {dayText(c.last.at)}</> : "No order or invoice yet"}</p>
              <p className="mt-1 text-xs text-muted">Joined {dayText(c.createdAt)} · {REACH[c.reach]} · {c.offers ? "Agreed to offers" : "No offers"}{c.lastTextAt ? ` · Last text ${dayText(c.lastTextAt)}` : ""}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {c.reach !== "sms" && <a href={`https://wa.me/${intlDigits(c.phone)}${may(c) && message.trim() ? `?text=${encodeURIComponent(fill(message, c))}` : ""}`} target="_blank" rel="noreferrer" className={`${quietButton} inline-flex items-center gap-1.5 py-1.5!`} data-testid="customer-whatsapp"><MessageCircle size={14} /> WhatsApp</a>}
                {c.offers && <button type="button" className={`${quietButton} py-1.5!`} onClick={() => confirmThen(`Stop offers to ${c.name}? Only they can switch them on again.`, "Stop offers", () => post({ action: "stopOffers", id: c.id }, `${c.name} gets no more offers.`))} data-testid="customer-stop">Stop offers</button>}
                <button type="button" aria-label={`Delete ${c.name}`} title="Delete" className="ml-auto rounded-lg p-2 text-red-600 hover:bg-soft" onClick={() => confirmThen(`Delete the shop account of ${c.name}? Their orders and invoices stay. This cannot be undone.`, "Delete", () => post({ action: "delete", id: c.id }, `${c.name} was deleted.`))} data-testid="customer-delete"><Trash2 size={15} /></button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {rows.length > limit && <div className="p-5 text-center"><button type="button" className={quietButton} onClick={() => setLimit(limit + STEP)}>Show more ({rows.length - limit})</button></div>}
    </div>
  );
}
