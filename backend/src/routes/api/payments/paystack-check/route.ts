import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { checkPaystackKey, settings } from "@/server/payments";
import { region } from "@/server/region";

// Admin, Settings -> Payments -> Check keys: is this Paystack secret key right, live or test, and in which currency.
export async function POST(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Admin only." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { secretKey?: string };
  const key = String(body.secretKey ?? "").slice(0, 200).trim() || settings().paystackSecretKey?.trim() || "";
  const result = await checkPaystackKey(key);
  const currency = region().currency;
  return NextResponse.json({ ...result, businessCurrency: currency, currencyMatches: result.currencies.length === 0 || result.currencies.includes(currency) });
}
