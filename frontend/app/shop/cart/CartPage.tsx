"use client";

// The Shop's cart and checkout: change quantities, then place the order with where to deliver.
// First choice: Mobile Money, with the PIN message straight to the buyer's phone (PayPrompt, ?pay=<order id>).
// Or a card on Paystack's page, or on delivery.
// The buyer can also send the money to the shop's own MoMo or bank account (SendMoney, ?send=<order id>).
// Coming back from Paystack (?paid=<order id>), the page asks the server whether the order is paid.

import Link from "next/link";
import { useEffect, useState } from "react";
import { CheckCircle2, CreditCard, Landmark, Loader2, Minus, Package, Plus, Send, Smartphone, Trash2, Truck } from "lucide-react";

import { TowerLoading } from "@/components/TowerLoader";
import { PlaceLocation, type Gps } from "../../hotspot-plan/PlaceLocation";
import type { Prompt } from "@/components/pay/MomoPrompt";
import { momoNetwork } from "@/components/pay/MomoPrompt";
import { PayPrompt } from "./PayPrompt";
import { SendInvoice } from "./SendInvoice";
import { SendMoney, type Transfer } from "./SendMoney";
import { ShopHeader } from "../ShopHeader";
import { ShopAccountForm, useShopper } from "../shopAccount";
import { money, saving, useCart, useShopProducts } from "../shopCart";

const field = "h-12 w-full rounded-lg border border-line bg-surface px-4 text-sm text-ink outline-none focus:border-focus";
type Order = { number: string; total: number; subtotal?: number; discount?: { label: string; percent: number; amount: number }; phone: string; items: { name: string; qty: number; total: number }[]; payment?: { method: "online" | "delivery"; status: string } };
type Back = { state: "checking" } | { state: "paid" | "unpaid" | "error"; number?: string; message: string; whatsapp?: string };

type Way = "prompt" | "online" | "momo" | "bank" | "delivery";
const WAYS: [Way, string, string, typeof Truck][] = [
  ["prompt", "Mobile Money", "Enter your PIN on your phone", Smartphone],
  ["online", "Card", "Visa, Mastercard and more", CreditCard],
  ["momo", "Send it yourself", "To our MoMo number", Send],
  ["bank", "Bank transfer", "To our bank account", Landmark],
  ["delivery", "Pay on delivery", "We call to confirm", Truck],
];

export function CartPage() {
  const shop = useShopProducts();
  const { lines, setQty, clear } = useCart();
  const { shopper, setAnswer } = useShopper();
  // Name and phone start as in the shop account; they can be changed for this delivery.
  const [typed, setForm] = useState<{ name?: string; phone?: string; email: string; region: string; address: string; note: string }>({ email: "", region: "", address: "", note: "" });
  const form = { ...typed, name: typed.name ?? shopper?.name ?? "", phone: typed.phone ?? shopper?.phone ?? "" };
  const [gps, setGps] = useState<Gps | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [order, setOrder] = useState<Order | null>(null);
  const [whatsapp, setWhatsapp] = useState("");
  const [picked, setPay] = useState<Way | null>(null);
  const [send, setSend] = useState<{ id: string; start?: Transfer } | null>(null);
  const [back, setBack] = useState<Back | null>(null);
  const [prompt, setPrompt] = useState<{ id: string; number?: string; amount?: string; phone?: string; start?: Prompt } | null>(null);
  const [payTyped, setPayPhone] = useState<string | null>(null);
  // The number to pay with: the phone they gave, when it can pay with Mobile Money.
  const payPhone = payTyped ?? (momoNetwork(form.phone) ? form.phone : "");
  const ways = WAYS.filter(([k]) => k === "delivery" || (k === "prompt" ? shop?.payPrompt : k === "online" ? shop?.payOnline : shop?.payTo?.includes(k)));
  const pay = ways.some(([k]) => k === picked) ? picked! : ways[0][0];
  const payOnline = pay === "online";

  // Opened again to send the money (?send=<order id>) or to go on with a Mobile Money payment (?pay=<order id>).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search), id = q.get("send"), pay = q.get("pay");
    if (id) queueMicrotask(() => setSend({ id }));
    else if (pay) queueMicrotask(() => setPrompt({ id: pay }));
  }, []);

  // Back from Paystack checkout: is the order paid?
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("paid");
    if (!id) return;
    let stop = false;
    queueMicrotask(() => !stop && setBack({ state: "checking" }));
    fetch(`/api/shop/order/verify?id=${encodeURIComponent(id)}`, { cache: "no-store" })
      .then(async (r) => {
        const d = (await r.json().catch(() => ({}))) as { paid?: boolean; number?: string; message?: string; whatsapp?: string };
        if (stop) return;
        if (!r.ok) setBack({ state: "error", message: d.message || "Could not check the payment." });
        else setBack({ state: d.paid ? "paid" : "unpaid", number: d.number, message: d.message || "", whatsapp: d.whatsapp });
        if (d.paid) clear();
      })
      .catch(() => !stop && setBack({ state: "error", message: "Could not reach the server to check the payment." }));
    return () => { stop = true; };
  }, [clear]);

  const products = (shop?.products ?? []).filter((p) => !p.soon);
  const rows = lines
    .map((l) => ({ line: l, product: products.find((p) => p.id === l.productId) }))
    .filter((r) => r.product);
  const gone = shop ? lines.filter((l) => !products.some((p) => p.id === l.productId)) : [];
  // Same sums as placeOrder on the server, which decides.
  const subtotal = Math.round(rows.reduce((s, r) => s + r.product!.price * r.line.qty, 0) * 100) / 100;
  const offer = shop?.offer;
  const off = offer && subtotal >= offer.minTotal ? Math.round(subtotal * offer.percent) / 100 : 0;
  const total = Math.round((subtotal - off) * 100) / 100;
  const saved = Math.round((rows.reduce((s, r) => s + saving(r.product!) * r.line.qty, 0) + off) * 100) / 100;
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const showOrder = (o: Order, link: string) => { setPrompt(null); setWhatsapp(link); setOrder(o); window.history.replaceState(null, "", "/shop/cart"); window.scrollTo({ top: 0 }); };

  async function placeOrder(event: React.FormEvent) {
    event.preventDefault();
    if (pay === "prompt" && !momoNetwork(payPhone)) { setError("Enter the MTN, Telecel or AirtelTigo number you want to pay with, like 0241234567."); return; }
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/shop/order", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...form, gps, pay, ...(pay === "prompt" ? { payPhone } : {}), items: rows.map((r) => ({ productId: r.line.productId, qty: r.line.qty })) }),
      });
      const d = (await r.json().catch(() => ({}))) as { message?: string; order?: Order & { id: string }; prompt?: Prompt; payUrl?: string; payError?: string; whatsapp?: string; needAccount?: boolean; transfer?: Transfer };
      if (d.needAccount) { setAnswer({ customer: null, history: [] }); return; }
      if (!r.ok || !d.order) { setError(d.message || "Something went wrong. Try again."); return; }
      if (d.transfer) {
        clear();
        window.history.replaceState(null, "", `/shop/cart?send=${encodeURIComponent(d.transfer.id)}`);
        setSend({ id: d.transfer.id, start: d.transfer });
        window.scrollTo({ top: 0 });
        return;
      }
      if (d.prompt) {
        clear();
        window.history.replaceState(null, "", `/shop/cart?pay=${encodeURIComponent(d.order.id)}`);
        setPrompt({ id: d.order.id, number: d.order.number, amount: money(d.order.total), phone: payPhone, start: d.prompt });
        window.scrollTo({ top: 0 });
        return;
      }
      if (d.payUrl) {
        // Paystack's own page takes the payment, then sends the buyer back here.
        clear();
        window.location.assign(d.payUrl);
        return;
      }
      if (d.payError) setError(`Your order is saved, but online payment could not start (${d.payError}). We will call you to arrange payment.`);
      setWhatsapp(d.whatsapp ?? "");
      setOrder(d.order);
      clear();
      window.scrollTo({ top: 0 });
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-soft text-ink">
      <ShopHeader />
      <div className="mx-auto max-w-[1100px] px-5 py-10 lg:px-8">
        {send ? (
          <div className="mx-auto max-w-xl rounded-2xl border border-line bg-surface p-5 text-center sm:p-8">
            <SendMoney id={send.id} start={send.start} />
            <Link href="/shop" className="mt-6 inline-block text-sm font-bold underline">Back to the shop</Link>
          </div>
        ) : prompt ? (
          <div className="mx-auto max-w-md rounded-2xl border border-line bg-surface p-5 text-center sm:p-8" data-testid="pay-prompt">
            <PayPrompt {...prompt} onPaid={(number, link) => { setPrompt(null); setBack({ state: "paid", number, message: "", whatsapp: link }); window.history.replaceState(null, "", "/shop/cart"); }} onDelivery={(o, link) => showOrder(o as Order, link)} />
          </div>
        ) : back ? (
          <div className="mx-auto max-w-xl rounded-2xl border border-line bg-surface p-8 text-center" data-testid="pay-back">
            {back.state === "checking" ? (
              <p className="flex items-center justify-center gap-2 text-muted"><Loader2 size={18} className="animate-spin" /> Checking your payment…</p>
            ) : (
              <>
                {back.state === "paid" && <CheckCircle2 size={44} className="mx-auto" style={{ color: "#16a34a" }} />}
                <h1 className="mt-3 text-2xl font-black">
                  {back.state === "paid" ? `Paid. Order ${back.number} is confirmed` : back.number ? `Order ${back.number} is not paid yet` : "Payment check"}
                </h1>
                <p className="mt-2 text-muted">
                  {back.state === "paid"
                    ? "Thank you. We will call you to arrange delivery."
                    : `${back.message} Your order is saved: we will call you to arrange payment and delivery.`}
                </p>
                {back.whatsapp && <SendInvoice link={back.whatsapp} number={back.number ?? ""} />}
              </>
            )}
            <Link href="/shop" className="mt-6 inline-block rounded-lg bg-primary px-5 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover">
              Back to the shop
            </Link>
          </div>
        ) : order ? (
          <div className="mx-auto max-w-xl rounded-2xl border border-line bg-surface p-8 text-center" data-testid="order-done">
            <CheckCircle2 size={44} className="mx-auto" style={{ color: "#16a34a" }} />
            <h1 className="mt-3 text-2xl font-black">Order {order.number} placed</h1>
            <p className="mt-2 text-muted">
              Thank you. We will call you on {order.phone} to confirm your order and arrange delivery. {error ? "" : "You pay when it arrives."}
            </p>
            {whatsapp && <SendInvoice link={whatsapp} number={order.number} />}
            <ul className="mt-5 divide-y divide-line rounded-xl border border-line text-left text-sm">
              {order.items.map((i) => (
                <li key={i.name} className="flex justify-between gap-3 px-4 py-2.5">
                  <span>{i.qty} × {i.name}</span>
                  <span className="font-semibold">{money(i.total)}</span>
                </li>
              ))}
              {order.discount && <li className="flex justify-between gap-3 px-4 py-2.5"><span>{order.discount.label} ({order.discount.percent}%)</span><span className="font-semibold">-{money(order.discount.amount)}</span></li>}
              <li className="flex justify-between px-4 py-2.5 font-black"><span>Total</span><span>{money(order.total)}</span></li>
            </ul>
            <Link href="/shop" className="mt-6 inline-block rounded-lg bg-primary px-5 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover">
              Back to the shop
            </Link>
          </div>
        ) : shop === undefined ? (
          <div className="py-16"><TowerLoading label="Loading" /></div>
        ) : !shop || !shop.open ? (
          <p className="py-16 text-center text-muted">The shop is closed right now. Please check back soon.</p>
        ) : rows.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-surface px-5 py-14 text-center" data-testid="cart-empty">
            <Package size={32} className="mx-auto text-faint" />
            <p className="mt-2 font-semibold">Your cart is empty</p>
            <Link href="/shop" className="mt-2 inline-block text-sm font-bold underline">Browse the shop</Link>
          </div>
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <section>
              <h1 className="mb-4 text-3xl font-black">Your cart</h1>
              {gone.length > 0 && (
                <p className="mb-3 rounded-lg bg-surface px-4 py-2.5 text-sm text-muted">
                  {gone.length} item{gone.length === 1 ? " is" : "s are"} no longer sold and {gone.length === 1 ? "was" : "were"} left out.
                </p>
              )}
              <ul className="space-y-3" data-testid="cart-lines">
                {rows.map(({ line, product: p }) => (
                  <li key={line.productId} data-testid="cart-line" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-line bg-surface p-3 sm:flex-nowrap">
                    <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-white p-2">
                      {p!.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p!.photoUrl} alt={p!.name} className="h-full w-full object-contain" />
                      ) : (
                        <Package size={28} className="text-faint" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold">{p!.name}</p>
                      <p className="text-sm text-muted">{money(p!.price)} each{saving(p!) > 0 && <span className="ml-1.5 line-through">{money(p!.oldPrice!)}</span>}</p>
                      <div className="mt-2 flex items-center gap-2">
                        <button type="button" aria-label="One less" onClick={() => setQty(line.productId, line.qty - 1)} className="grid h-8 w-8 place-items-center rounded-lg border border-line hover:bg-soft"><Minus size={14} /></button>
                        <span className="w-8 text-center font-bold tabular-nums" data-testid="cart-qty">{line.qty}</span>
                        <button type="button" aria-label="One more" onClick={() => setQty(line.productId, line.qty + 1)} className="grid h-8 w-8 place-items-center rounded-lg border border-line hover:bg-soft"><Plus size={14} /></button>
                        <button type="button" aria-label={`Remove ${p!.name}`} onClick={() => setQty(line.productId, 0)} className="ml-2 grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-soft"><Trash2 size={15} /></button>
                      </div>
                    </div>
                    <p className="w-full text-right font-black tabular-nums sm:w-auto">{money(p!.price * line.qty)}</p>
                  </li>
                ))}
              </ul>
              <div className="mt-4 rounded-2xl border border-line bg-surface px-4 py-3">
                {off > 0 && (
                  <>
                    <p className="flex justify-between text-sm text-muted"><span>Items</span><span>{money(subtotal)}</span></p>
                    <p className="flex justify-between text-sm font-semibold" data-testid="cart-discount"><span>{offer!.label} ({offer!.percent}%)</span><span>-{money(off)}</span></p>
                  </>
                )}
                <p className="flex justify-between text-lg font-black" data-testid="cart-total"><span>Total</span><span>{money(total)}</span></p>
                {saved > 0 && <p className="text-right text-sm font-bold text-red-700" data-testid="cart-saved">You save {money(saved)}</p>}
                {offer && !off && <p className="text-xs text-muted">Order for {money(offer.minTotal)} or more to get {offer.percent}% off.</p>}
              </div>
              {shop.planOpen && <Link href="/hotspot-plan?cart=1" className="mt-3 inline-block text-sm font-bold underline" data-testid="cart-estimate">Get an estimate of these items (PDF)</Link>}
              <p className="mt-2 text-xs text-muted">Shipped to you. Delivery cost, if any, is agreed when we call you.</p>
            </section>

            {!shopper ? (shopper === undefined ? <div /> : <ShopAccountForm title="First, your name and number" hint="This opens your shop account, so we can send your invoice and reach you. No password needed." button="Continue" onDone={setAnswer} />) : <form onSubmit={placeOrder} className="h-fit rounded-2xl border border-line bg-surface p-5" data-testid="checkout">
              <h2 className="text-xl font-black">Where should we deliver?</h2>
              {ways.length > 1 ? (
                <div className="mt-3 grid grid-cols-2 gap-2" data-testid="checkout-pay">
                  {ways.map(([key, title, sub, Icon]) => (
                    <button
                      key={key}
                      type="button"
                      data-testid={`pay-${key}`}
                      onClick={() => setPay(key)}
                      aria-pressed={pay === key}
                      className={`rounded-xl border px-3 py-2.5 text-left ${pay === key ? "border-ink ring-1 ring-ink" : "border-line hover:bg-soft"}`}
                    >
                      <span className="flex items-center gap-1.5 text-sm font-bold"><Icon size={15} /> {title}</span>
                      <span className="block text-xs text-muted">{sub}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="mt-1 text-sm text-muted">You pay on delivery: we call you to confirm.</p>
              )}
              <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2">
                <input className={field} placeholder="Your name or business" value={form.name} onChange={set("name")} required data-testid="checkout-name" />
                <input type="tel" className={field} placeholder="Phone / WhatsApp" value={form.phone} onChange={set("phone")} required data-testid="checkout-phone" />
                {pay === "prompt" && (
                  <label className="col-span-full block">
                    <span className="mb-1 block text-sm font-semibold">Mobile Money number to pay with</span>
                    <input type="tel" className={field} placeholder="0241234567" value={payPhone} onChange={(e) => setPayPhone(e.target.value)} required data-testid="checkout-pay-phone" />
                    <span className="mt-1 block text-xs text-muted">{momoNetwork(payPhone) ? `${momoNetwork(payPhone)}. ` : ""}You enter your PIN on this phone, not here.</span>
                  </label>
                )}
                <input type="email" className={`${field} col-span-full`} placeholder={payOnline ? "Email (for the receipt)" : "Email (optional)"} value={form.email} onChange={set("email")} required={payOnline} data-testid="checkout-email" />
                <input className={field} placeholder="Country and region or state" value={form.region} onChange={set("region")} required maxLength={60} data-testid="checkout-region" />
                <input className={field} placeholder="City or town, street and a landmark" value={form.address} onChange={set("address")} required data-testid="checkout-address" />
                <PlaceLocation gps={gps} onGps={setGps} />
                <textarea className="col-span-full min-h-20 w-full rounded-lg border border-line bg-surface px-4 py-3 text-sm outline-none focus:border-focus" placeholder="Anything we should know (optional)" value={form.note} onChange={set("note")} maxLength={500} />
                {error && <p className="col-span-full rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
                <button type="submit" disabled={busy} data-testid="checkout-submit" className="col-span-full h-12 rounded-lg bg-primary text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-60">
                  {busy ? "Please wait…" : payOnline || pay === "prompt" ? `Pay ${money(total)}` : `Place order · ${money(total)}`}
                </button>
              </div>
            </form>}
          </div>
        )}
      </div>
    </main>
  );
}
