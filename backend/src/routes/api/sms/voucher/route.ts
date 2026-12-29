import { sellerFinder } from "@/server/voucherSide";
import { staffMaySeeVoucher, staffOf } from "@/server/staff";
import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { limited } from "@/server/limit";
import { findPackageByName, findVoucher, oneDay, packageBytes, updateVoucher } from "@/server/packages";
import { sendSms } from "@/server/sms";
import { senderNameFor } from "@/server/senderName";
import { getState } from "@/server/store";
import { policyForAgent } from "@/server/access";

type Policy = { agentResellingEnabled?: boolean; smsVoucherSalesEnabled?: boolean };

function describe(pkg: { durationValue?: number; durationUnit?: string; fupValue?: number | null; fupUnit?: string } | null) {
  if (!pkg) return "";
  const time = pkg.durationValue ? oneDay(`${pkg.durationValue} ${String(pkg.durationUnit ?? "").toLowerCase()}`) : "";
  const data = pkg.fupValue ? `${pkg.fupValue} ${pkg.fupUnit ?? "GB"}` : "";
  return [time, data].filter(Boolean).join(", ");
}

// Send a voucher to a customer's phone through the SMS gateway (Settings → SMS).
//   POST { code, phone }
// Admin: any voucher. Agent: only their own vouchers, and only when Main hotspot settings →
// Agents → "Sell vouchers by SMS" is on.
export async function POST(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || (session.role !== "admin" && session.role !== "agent")) {
    return NextResponse.json({ ok: false, message: "Sign in first." }, { status: 401 });
  }
  if (limited(`smsv|${session.sub}`, 30, 60_000)) return NextResponse.json({ ok: false, message: "Too many messages. Wait a minute." }, { status: 429 });
  const body = (await request.json().catch(() => ({}))) as { code?: string; phone?: string };
  const code = String(body.code ?? "").trim().slice(0, 64);
  const phone = String(body.phone ?? "").trim().slice(0, 32);
  if (!code) return NextResponse.json({ ok: false, message: "Which voucher?" }, { status: 400 });
  if (phone.replace(/[^0-9]/g, "").length < 9) return NextResponse.json({ ok: false, message: "Enter the customer's phone number, like 0244123456." }, { status: 400 });

  const v = findVoucher(code);
  if (!v) return NextResponse.json({ ok: false, message: "That voucher was not found." }, { status: 404 });
  if (session.role === "agent") {
    const agents = getState("agents")?.value;
    const me = Array.isArray(agents) ? (agents as Record<string, unknown>[]).find((a) => a?.id === session.sub) : null;
    const policy = policyForAgent(me, (getState("hotspotPolicySettings")?.value ?? {}) as Policy);
    if (!policy.smsVoucherSalesEnabled) {
      return NextResponse.json({ ok: false, message: "Selling vouchers by SMS is switched off by the owner." }, { status: 403 });
    }
    if (sellerFinder()(v) !== session.sub) return NextResponse.json({ ok: false, message: "You can only send your own vouchers." }, { status: 403 });
  }
  if (session.st) {
    const staff = staffOf(session);
    if (!staff || !staffMaySeeVoucher(staff, v as unknown as Record<string, unknown>)) return NextResponse.json({ ok: false, message: "This voucher is not on your routers." }, { status: 403 });
  }
  if (v.hold) return NextResponse.json({ ok: false, message: "That voucher is blocked. Unblock it first." }, { status: 409 });
  if (v.status === "Expired") return NextResponse.json({ ok: false, message: "That voucher has expired." }, { status: 409 });

  const pkg = findPackageByName(v.packageName);
  const what = describe(pkg ? { ...pkg, fupValue: packageBytes(pkg) ? pkg.fupValue : null } : null);
  const business = senderNameFor((v as { routerIp?: string | null }).routerIp);
  const pass = v.password ? ` Password: ${v.password}.` : "";
  const message = `${business}: your WiFi voucher for ${v.packageName}${what ? ` (${what})` : ""} is ${v.code}.${pass} Join the WiFi and enter it on the login page.`;

  const result = await sendSms(phone, message.slice(0, 300));
  if (result.ok) updateVoucher(v.code, { redeemerPhone: phone, delivery: "SMS" });
  return NextResponse.json({ ok: result.ok, message: result.ok ? `Sent to ${phone}.` : result.detail }, { status: result.ok ? 200 : 502 });
}
