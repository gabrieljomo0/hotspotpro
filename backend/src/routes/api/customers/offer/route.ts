import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { DEFAULT_WINBACK, resendVoucher, sendNotice, sendOffer } from "@/server/community";
import { limited } from "@/server/limit";
import { setState } from "@/server/store";

// Owner: text an offer to chosen customers (only those who said yes to offers get it).
//   POST { phones: string[], message }
//   POST { kind: "notice", phones, message }  a notice about their WiFi: goes to everyone picked
//   POST { kind: "voucher", phones: [phone] }  text one customer their last voucher code again
// Or save the automatic win-back:  POST { winback: { enabled, days, message } }
export async function POST(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Admin only." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { phones?: string[]; message?: string; kind?: "offer" | "notice" | "voucher"; winback?: { enabled?: boolean; days?: number; message?: string } };
  if (body.winback) {
    const w = body.winback;
    setState("winbackSettings", {
      enabled: w.enabled === true,
      days: Math.max(3, Math.min(180, Math.round(Number(w.days) || DEFAULT_WINBACK.days))),
      message: String(w.message || DEFAULT_WINBACK.message).replace(/[\r\n]+/g, " ").slice(0, 300),
    }, `admin:${session.sub}`);
    return NextResponse.json({ ok: true });
  }
  if (body.kind === "voucher") {
    if (limited(`voucher|${session.sub}`, 20, 60_000)) return NextResponse.json({ message: "Wait a minute before sending again." }, { status: 429 });
    const r = await resendVoucher(String(body.phones?.[0] ?? ""), session.email);
    return NextResponse.json(r, { status: r.ok ? 200 : 400 });
  }
  if (limited(`offer|${session.sub}`, 5, 60_000)) return NextResponse.json({ message: "Wait a minute before sending again." }, { status: 429 });
  const message = String(body.message ?? "").replace(/[\r\n]+/g, " ").trim();
  if (message.length < 5) return NextResponse.json({ message: "Write the message first." }, { status: 400 });
  if (!Array.isArray(body.phones) || body.phones.length === 0) return NextResponse.json({ message: "Pick at least one customer." }, { status: 400 });
  if (body.kind === "notice") return NextResponse.json(await sendNotice(body.phones.map(String), message.slice(0, 300), session.email));
  const result = await sendOffer(body.phones.map(String), message.slice(0, 300), session.email);
  return NextResponse.json(result);
}
