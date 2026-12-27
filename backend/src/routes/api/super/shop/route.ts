import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { addAudit } from "@/server/store";
import { billingCurrency } from "@/server/billing";
import { SHOP_CATEGORIES, acceptStarterPrices, listOrders, listProducts, removeOrder, removeProduct, saveOffer, saveProduct, setOrderStatus, setPrice, shopOffer, shopOpen } from "@/server/shop";

// Super admin → Shop. GET: products, orders and categories.
// POST { action: "save", product } | { action: "price", id, price } | { action: "offer", offer } | { action: "remove", id } | { action: "status", id, status } | { action: "removeOrder", id }.
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  return NextResponse.json({ open: shopOpen(), categories: SHOP_CATEGORIES, products: listProducts(), orders: listOrders(), currency: billingCurrency(), offer: shopOffer() });
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { action?: string; id?: string; status?: string; product?: Record<string, unknown>; price?: unknown; offer?: Record<string, unknown> };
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
  if (body.action === "offer" && body.offer && typeof body.offer === "object") {
    const result = saveOffer(body.offer);
    if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
    addAudit({ type: "site", text: result.offer.on ? `Shop discount on: ${result.offer.percent}%` : "Shop discount off", actor: guard.email });
    return NextResponse.json(result);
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
