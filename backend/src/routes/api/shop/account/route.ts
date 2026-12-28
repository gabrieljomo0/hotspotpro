import { NextResponse } from "next/server";
import { createShopperToken, shopperCookie } from "@/server/auth";
import { crowdLimited } from "@/server/limit";
import { customerView, historyOf, openShopAccount, shopperOf } from "@/server/shopCustomers";

// Public: the shop account of this browser (name and phone, no password).
//   GET     { customer | null, history }    what was ordered and invoiced from this browser
//   POST    { name, phone, reach: "sms" | "whatsapp" | "both", offers }    open an account or change it
//   DELETE  sign out on this browser
const noStore = { headers: { "cache-control": "no-store" } };

export async function GET(request: Request) {
  const who = shopperOf(request);
  return NextResponse.json(who ? { customer: customerView(who.customer), history: historyOf(who) } : { customer: null, history: [] }, noStore);
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (crowdLimited("shop-account", request, body.phone, 6, 60, 10 * 60_000)) return NextResponse.json({ message: "Too many tries. Wait a few minutes." }, { status: 429 });
  const who = openShopAccount(body, shopperOf(request));
  if ("error" in who) return NextResponse.json({ message: who.error }, { status: 400 });
  const response = NextResponse.json({ customer: customerView(who.customer), history: historyOf(who) }, noStore);
  response.cookies.set(shopperCookie(createShopperToken(who.customer.id, who.device)));
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(shopperCookie("", 0));
  return response;
}
