import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { list } from "@/server/packages";
import { checkPayout, payoutReadiness, payouts, sendPayout } from "@/server/payouts";
import { publicOrigin } from "@/server/provision";

// Owner only: send agents their money by Mobile Money (Hubtel Send Money).
//   GET              -> { ready, test, reason, payouts, serverIp }
//   GET ?id=         -> one payout (checks Hubtel again if it is still waiting)
//   POST { agentId, amount, phone, note } -> send it
function owner(request: Request) {
  const s = sessionFromRequest(request);
  return s && s.role === "admin" && !s.st && !s.ro ? s : null;
}

let ip: { value: string; at: number } | null = null;
async function serverIp() {
  if (ip && Date.now() - ip.at < 3600_000) return ip.value;
  const value = await fetch("https://api.ipify.org", { signal: AbortSignal.timeout(4000) }).then((r) => r.text()).catch(() => "");
  if (value) ip = { value: value.trim(), at: Date.now() };
  return value.trim();
}

export async function GET(request: Request) {
  if (!owner(request)) return NextResponse.json({ message: "Only the business owner can send payouts." }, { status: 403 });
  const id = new URL(request.url).searchParams.get("id");
  if (id) {
    const p = payouts().find((x) => x.id === id);
    if (!p) return NextResponse.json({ message: "Not found." }, { status: 404 });
    const fresh = p.status === "pending" && Date.now() - (p.checkedAt ?? p.createdAt) > 20_000 ? await checkPayout(p.id) : p;
    return NextResponse.json({ payout: fresh }, { headers: { "cache-control": "no-store" } });
  }
  return NextResponse.json({ ...payoutReadiness(), payouts: payouts().slice(0, 100), serverIp: await serverIp() }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const s = owner(request);
  if (!s) return NextResponse.json({ message: "Only the business owner can send payouts." }, { status: 403 });
  const b = (await request.json().catch(() => ({}))) as { agentId?: string; amount?: number; phone?: string; note?: string };
  const agent = list<{ id: string; name: string; isDefault?: boolean }>("agents").find((a) => a.id === b.agentId && !a.isDefault);
  if (!agent) return NextResponse.json({ message: "Choose an agent." }, { status: 400 });
  const result = await sendPayout(agent, { amount: Number(b.amount), phone: String(b.phone ?? ""), note: String(b.note ?? "") }, s.email ?? "owner", publicOrigin(request));
  if (typeof result === "string") return NextResponse.json({ message: result }, { status: 400 });
  return NextResponse.json({ payout: result });
}
