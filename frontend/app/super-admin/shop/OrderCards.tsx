"use client";

// Super admin → Shop → Orders: one card per order with everything needed to send it out: paid or not, the items,
// where it goes and by when. One button moves it along; the invoice goes to a rider on WhatsApp or as a PDF.

import { useState } from "react";
import { Clock, FileDown, MapPin, MessageCircle, Phone, Trash2 } from "lucide-react";

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { dateTimeText } from "@/lib/dates";
import { reportPdf, savePdf } from "@/lib/pdf";
import { Badge, Card, ago, intlDigits, primaryButton, quietButton } from "../ui";

export type Order = {
  id: string; number: string; createdAt: string; name: string; phone: string; email?: string; region: string; address: string; note?: string;
  items: { productId: string; name: string; price: number; qty: number; total: number }[]; subtotal?: number; discount?: { label: string; percent: number; amount: number }; total: number;
  status: "new" | "confirmed" | "shipped" | "delivered" | "cancelled";
  payment?: { method: "online" | "delivery" | "transfer"; status: "pending" | "paid" | "failed"; channel?: string; amount?: number; paidAt?: string; reference?: string; saidAt?: string };
  currency?: string;
  gps?: { lat: number; lng: number }; dueBy?: string | null;
  /** Another order with the same transaction ID. */
  sameId?: string;
};
type Act = (body: Record<string, unknown>, text: string) => Promise<void>;
const STATUS: Record<Order["status"], string> = { new: "New", confirmed: "Confirmed", shipped: "On its way", delivered: "Delivered", cancelled: "Cancelled" };
const TONE = { new: "blue", confirmed: "amber", shipped: "amber", delivered: "green", cancelled: "grey" } as const;

const paid = (o: Order) => o.payment?.status === "paid";
const unpaidOnline = (o: Order) => o.payment?.method === "online" && !paid(o);
/** Money the buyer sends to your own MoMo or bank account, not seen yet; and: they say it is sent. */
const unpaidSent = (o: Order) => o.payment?.method === "transfer" && !paid(o);
const toCheck = (o: Order) => unpaidSent(o) && !!o.payment!.saidAt && o.status !== "cancelled";
const place = (o: Order) => (o.payment?.channel === "bank" ? "bank account" : "MoMo");
const FILTERS: [string, string, (o: Order) => boolean][] = [
  ["todo", "To deliver", (o) => !!o.dueBy],
  ["check", "Check money", toCheck],
  ["unpaid", "Not paid", (o) => (unpaidOnline(o) || unpaidSent(o)) && !toCheck(o) && o.status !== "cancelled" && o.status !== "delivered"],
  ["done", "Delivered", (o) => o.status === "delivered"],
  ["off", "Cancelled", (o) => o.status === "cancelled"],
  ["", "All", () => true],
];
const payText = (o: Order, cash: (n: number) => string) => (paid(o) ? `PAID ${cash(o.payment?.amount ?? o.total)}` : toCheck(o) ? `CHECK ${cash(o.total)}, they say it is sent` : unpaidOnline(o) || unpaidSent(o) ? `NOT PAID ${cash(o.total)}` : `Collect ${cash(o.total)} on delivery`);
const map = (o: Order) => (o.gps ? `https://maps.google.com/?q=${o.gps.lat},${o.gps.lng}` : "");

const invoiceText = (o: Order, cash: (n: number) => string) => [
  `*Invoice ${o.number}*`, `*${payText(o, cash)}*`, "",
  ...o.items.map((i) => `${i.qty} x ${i.name} = ${cash(i.total)}`), ...(o.discount ? [`${o.discount.label}: -${cash(o.discount.amount)}`] : []), `Total: ${cash(o.total)}`, "",
  "Deliver to:", o.name, o.phone, `${o.address}, ${o.region}`, ...(map(o) ? [map(o)] : []), ...(o.note ? [`Note: ${o.note}`] : []), ...(o.dueBy ? ["", `Deliver by ${dateTimeText(o.dueBy)}`] : []),
].join("\n");

function invoicePdf(o: Order, cash: (n: number) => string) {
  savePdf(reportPdf(`Invoice ${o.number}`, [payText(o, cash), `ordered ${dateTimeText(o.createdAt)}`].join(" · "), [
    { title: "Deliver to", rows: [["Name", "Phone", "Address"], [o.name, o.phone, `${o.address}, ${o.region}${map(o) ? ` (${map(o)})` : ""}${o.note ? `. Note: ${o.note}` : ""}`]] },
    { title: "Items", total: true, rows: [["Item", "How many", "Price", "Total"], ...o.items.map((i) => [i.name, i.qty, i.price.toFixed(2), i.total.toFixed(2)]), ...(o.discount ? [[`${o.discount.label} (${o.discount.percent}%)`, "", "", (-o.discount.amount).toFixed(2)]] : []), ["Total", "", "", o.total.toFixed(2)]] },
  ]), `invoice-${o.number}`);
}

/** Time left to deliver, in words. */
function left(dueBy: string) {
  const h = (Date.parse(dueBy) - Date.now()) / 3600_000, n = Math.abs(h);
  const words = n >= 48 ? `${Math.floor(n / 24)} days` : n >= 1 ? `${Math.floor(n)} h` : `${Math.max(1, Math.round(n * 60))} min`;
  return { late: h < 0, text: h < 0 ? `${words} late` : `${words} left to deliver` };
}

function OrderCard({ o, cash, act }: { o: Order; cash: (n: number) => string; act: Act }) {
  const status = (s: Order["status"]) => void act({ action: "status", id: o.id, status: s }, `${o.number}: ${STATUS[s].toLowerCase()}.`);
  const next: [Order["status"], string] | null = unpaidOnline(o) || unpaidSent(o) ? null
    : o.status === "new" ? ["confirmed", "Confirm order"] : o.status === "confirmed" ? ["shipped", "Send it out"] : o.status === "shipped" ? ["delivered", paid(o) ? "Delivered" : "Delivered and paid"] : null;
  const due = o.dueBy ? left(o.dueBy) : null;
  const small = `${quietButton} inline-flex items-center gap-1.5 px-3! py-2!`;
  return (
    <Card>
      <div data-testid="shop-order-row">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="text-base text-ink">{o.number}</strong>
          <Badge tone={TONE[o.status]}>{STATUS[o.status]}</Badge>
          <span data-testid="order-pay"><Badge tone={paid(o) ? "green" : toCheck(o) ? "amber" : unpaidOnline(o) || unpaidSent(o) ? "red" : "grey"}>{payText(o, cash)}{paid(o) && (o.payment?.channel === "mobile_money" || o.payment?.channel === "momo") ? " · MoMo" : ""}</Badge></span>
          <span className="text-xs text-faint">{ago(o.createdAt)}</span>
          {due && <span className={`ml-auto inline-flex items-center gap-1 text-sm font-bold ${due.late ? "text-red-700" : "text-ink"}`} title={`Deliver by ${dateTimeText(o.dueBy)}`} data-testid="order-due"><Clock size={14} /> {due.text}</span>}
        </div>
        <div className="mt-3 grid gap-4 text-sm md:grid-cols-2">
          <ul className="space-y-1">
            {o.items.map((i) => <li key={i.productId} className="flex justify-between gap-3"><span><strong>{i.qty} ×</strong> {i.name}</span><span className="whitespace-nowrap">{cash(i.total)}</span></li>)}
            {o.discount && <li className="flex justify-between gap-3 text-muted"><span>{o.discount.label} ({o.discount.percent}%)</span><span>-{cash(o.discount.amount)}</span></li>}
            <li className="flex justify-between gap-3 border-t border-line-soft pt-1 font-bold text-ink"><span>Total</span><span>{cash(o.total)}</span></li>
          </ul>
          <div className="min-w-0">
            <p className="font-semibold text-ink">{o.name}</p>
            <a href={`tel:${o.phone}`} className="inline-flex items-center gap-1 underline"><Phone size={12} />{o.phone}</a>
            <p className="mt-1 break-words"><MapPin size={12} className="mr-1 inline" />{o.address}, {o.region}</p>
            {map(o) && <a href={map(o)} target="_blank" rel="noreferrer" className="font-semibold underline">Open on the map</a>}
            {o.note && <p className="mt-1 break-words text-muted">Note: {o.note}</p>}
          </div>
        </div>
        {unpaidSent(o) && o.status !== "cancelled" && (
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-tint px-4 py-3 text-sm" data-testid="order-transfer">
            <p className="mr-auto">
              {toCheck(o) ? <>They say they sent {cash(o.total)} to your {place(o)}. Transaction ID <strong>{o.payment!.reference}</strong>. Look for it before you send anything out.</> : o.payment!.status === "failed" ? <>You did not find the money{o.payment!.reference ? ` (ID ${o.payment!.reference})` : ""}. They were asked to check the ID.</> : <>They chose to send {cash(o.total)} to your {place(o)} and have not said it is sent.</>}
              {o.sameId && <strong className="block text-red-700">Order {o.sameId} has the same transaction ID.</strong>}
            </p>
            <button type="button" className={`${primaryButton} py-2!`} onClick={() => confirmThen(`Did you see ${cash(o.total)} from ${o.name} on your ${place(o)}?${o.sameId ? ` Order ${o.sameId} has the same transaction ID.` : ""}`, "Yes, money received", () => act({ action: "transfer", id: o.id, on: true }, `${o.number} is paid.`))} data-testid="order-received">Money received</button>
            {toCheck(o) && <button type="button" className={`${quietButton} py-2!`} onClick={() => void act({ action: "transfer", id: o.id, on: false }, `${o.number}: the buyer is asked to check the ID.`)} data-testid="order-not-found">Not found</button>}
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {next && <button type="button" className={`${primaryButton} py-2!`} onClick={() => (next[0] === "delivered" && !paid(o) ? confirmThen(`Did ${o.name} get the items and pay ${cash(o.total)}?`, "Yes, delivered and paid", () => status("delivered")) : status(next[0]))} data-testid="order-next">{next[1]}</button>}
          <a className={small} href={`https://wa.me/?text=${encodeURIComponent(invoiceText(o, cash))}`} target="_blank" rel="noreferrer" data-testid="order-whatsapp"><MessageCircle size={14} /> Send to rider</a>
          <a className={small} href={`https://wa.me/${intlDigits(o.phone)}`} target="_blank" rel="noreferrer"><MessageCircle size={14} /> Chat with buyer</a>
          <button type="button" className={small} onClick={() => invoicePdf(o, cash)} data-testid="order-pdf"><FileDown size={14} /> Invoice</button>
          <select aria-label="Order status" value={o.status} onChange={(e) => status(e.target.value as Order["status"])} className="ml-auto rounded-lg border border-line bg-surface px-2 py-2 text-xs font-semibold" data-testid="shop-order-status">
            {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <button type="button" aria-label={`Delete ${o.number}`} onClick={() => confirmThen(`Delete order ${o.number}? This cannot be undone.`, "Delete", () => act({ action: "removeOrder", id: o.id }, "Order deleted."))} className="rounded-lg p-2 text-muted hover:bg-soft"><Trash2 size={15} /></button>
        </div>
      </div>
    </Card>
  );
}

export function OrderCards({ orders, cash, act, searching }: { orders: Order[]; cash: (n: number, currency?: string) => string; act: Act; searching: boolean }) {
  const [filter, setFilter] = useState(() => (orders.some(toCheck) ? "check" : "todo"));
  const [limit, setLimit] = useState(30);
  const test = searching ? () => true : FILTERS.find((f) => f[0] === filter)![2];
  const rows = orders.filter(test);
  // The one that must go out first is on top.
  if (!searching && filter === "todo") rows.sort((a, b) => a.dueBy!.localeCompare(b.dueBy!));
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map(([id, name, t]) => (
          <button key={id} type="button" aria-pressed={!searching && filter === id} onClick={() => setFilter(id)} disabled={searching} data-testid={`orders-${id || "all"}`}
            className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${!searching && filter === id ? "border-primary bg-tint ring-1 ring-primary" : "border-line bg-surface"}`}>
            {name} ({orders.filter(t).length})
          </button>
        ))}
      </div>
      {!rows.length && <p className="rounded-2xl border border-dashed border-line bg-surface px-5 py-12 text-center text-sm text-muted">{searching ? "No order matches." : filter === "todo" ? "Nothing to deliver right now." : "No orders here."}</p>}
      <div className="grid gap-4">{rows.slice(0, limit).map((o) => <OrderCard key={o.id} o={o} cash={(n) => cash(n, o.currency)} act={act} />)}</div>
      {rows.length > limit && <p className="mt-4 text-center"><button type="button" className={quietButton} onClick={() => setLimit(limit + 30)}>Show more</button></p>}
    </>
  );
}
