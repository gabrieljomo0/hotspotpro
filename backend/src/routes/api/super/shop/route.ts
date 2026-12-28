import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { addAudit } from "@/server/store";
import { billingCurrency, paystackEnabled } from "@/server/billing";
import { CURRENCIES } from "@/server/region";
import { SHOP_CATEGORIES, acceptStarterPrices, checkTransfer, listOrders, listProducts, removeOrder, removeProduct, sameReference, saveOffer, saveProduct, setOrderStatus, setPrice, setPromo, setShopCurrency, setShopOpen, shopCurrency, shopOffer, shopOpen, shopPay, showProducts } from "@/server/shop";
import { dueBy, orderAlertSettings, saveOrderAlerts, testOrderAlert } from "@/server/shopAlerts";

// Super admin → Shop. GET: products, orders and categories.
// POST { action: "open", on } | { action: "promo", id, price, until } | { action: "transfer", id, on } (the money came, or not) | { action: "show", ids, show } archives items or puts them back | { action: "alerts", alerts } | { action: "testAlert" } |
// { action: "save", product } | { action: "price", id, price } | { action: "offer", offer } | { action: "remove", id } | { action: "status", id, status } | { action: "removeOrder", id }.
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const alerts = orderAlertSettings(), orders = listOrders();
  return NextResponse.json({ open: shopOpen(), pay: { paystack: paystackEnabled(), momo: shopPay().momo?.number, bank: shopPay().bank?.account }, categories: SHOP_CATEGORIES, products: listProducts(), alerts, orders: orders.map((o) => ({ ...o, dueBy: dueBy(o, alerts.hours), sameId: sameReference(o, orders) })), currency: shopCurrency(), payCurrency: billingCurrency(), currencies: CURRENCIES, offer: shopOffer() });
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { action?: string; id?: string; status?: string; product?: Record<string, unknown>; price?: unknown; offer?: Record<string, unknown>; ids?: unknown; currency?: unknown; show?: unknown; alerts?: Record<string, unknown>; on?: unknown; until?: unknown };
  if (body.action === "save" && body.product && typeof body.product === "object") {
    const result = saveProduct(body.product);
    if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
    addAudit({ type: "site", text: `Saved shop item "${result.product.name}"`, actor: guard.email });
    return NextResponse.json(result);
  }
  if (body.action === "price" && typeof body.id === "string") {
    const result = setPrice(body.id, body.price);
    if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
    addAudit({ type: "site", text: `Set the price of "${result.product.name}" to ${result.product.price}`, actor: guard.email });
    return NextResponse.json(result);
  }
  if (body.action === "open" && typeof body.on === "boolean") {
    setShopOpen(body.on);
    addAudit({ type: "site", text: body.on ? "Opened the shop" : "Closed the shop", actor: guard.email });
    return NextResponse.json({ open: shopOpen() });
  }
  if (body.action === "promo" && typeof body.id === "string") {
    const result = setPromo(body.id, body.price, body.until);
    if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
    addAudit({ type: "site", text: result.product.promoPrice ? `Promotion on "${result.product.name}": ${result.product.promoPrice}` : `Ended the promotion on "${result.product.name}"`, actor: guard.email });
    return NextResponse.json(result);
  }
  if (body.action === "transfer" && typeof body.id === "string" && typeof body.on === "boolean") {
    const result = checkTransfer(body.id, body.on);
    if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
    addAudit({ type: "site", text: `Shop order ${result.order.number}: money ${body.on ? "received" : "not found"}`, actor: guard.email });
    return NextResponse.json(result);
  }
  if (body.action === "offer" && body.offer && typeof body.offer === "object") {
    const result = saveOffer(body.offer);
    if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
    addAudit({ type: "site", text: result.offer.on ? `Shop discount on: ${result.offer.percent}%` : "Shop discount off", actor: guard.email });
    return NextResponse.json(result);
  }
  if (body.action === "show" && typeof body.show === "boolean") {
    const count = showProducts(body.ids, body.show);
    addAudit({ type: "site", text: body.show ? `Put ${count} shop item(s) back in the shop` : `Archived ${count} shop item(s)`, actor: guard.email });
    return NextResponse.json({ ok: true, count });
  }
  if (body.action === "currency") {
    const result = setShopCurrency(body.currency);
    if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
    addAudit({ type: "settings", text: `Shop prices are now in ${result.currency}`, actor: guard.email });
    return NextResponse.json(result);
  }
  if (body.action === "alerts" && body.alerts && typeof body.alerts === "object") {
    const result = saveOrderAlerts(body.alerts);
    if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
    addAudit({ type: "settings", text: "Changed the shop order alerts", actor: guard.email });
    return NextResponse.json({ alerts: orderAlertSettings() });
  }
  if (body.action === "testAlert") {
    const result = await testOrderAlert();
    return "error" in result ? NextResponse.json({ message: result.error }, { status: 400 }) : NextResponse.json(result);
  }
  if (body.action === "acceptPrices") {
    const count = acceptStarterPrices();
    addAudit({ type: "site", text: `Accepted the suggested prices of ${count} shop items`, actor: guard.email });
    return NextResponse.json({ ok: true, count });
  }
  if (body.action === "remove" && typeof body.id === "string") {
    const result = removeProduct(body.id);
    if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
    addAudit({ type: "site", text: "Removed a shop item", actor: guard.email });
    return NextResponse.json({ ok: true });
  }
  if (body.action === "status" && typeof body.id === "string") {
    const result = setOrderStatus(body.id, body.status);
    if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
    addAudit({ type: "site", text: `Shop order ${result.number} marked ${result.status}`, actor: guard.email });
    return NextResponse.json({ order: result });
  }
  if (body.action === "removeOrder" && typeof body.id === "string") {
    if (!removeOrder(body.id)) return NextResponse.json({ message: "Not found." }, { status: 404 });
    addAudit({ type: "site", text: "Deleted a shop order", actor: guard.email });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ message: "Unknown action." }, { status: 400 });
}
