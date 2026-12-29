import { NextResponse } from "next/server";
import { atLimit, clientIp, crowdLimited, limited } from "@/server/limit";
import { scanned, tenantOfScan } from "@/server/scan";
import { withTenant } from "@/server/store";

// Public: a printed voucher's QR code was scanned. Which Wi-Fi is it for, is the phone on it, and where does it log in?
//   POST { id, code } → { wifi, here, login }
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { id?: unknown; code?: unknown };
  const wrong = `scan-wrong|${clientIp(request)}`;
  if (atLimit(wrong, 60, 60_000) || crowdLimited("scan", request, body.code, 20, 1200)) return NextResponse.json({ message: "Too many attempts. Wait a minute." }, { status: 429 });
  const tenant = typeof body.id === "string" ? tenantOfScan(body.id) : null;
  const answer = tenant && typeof body.code === "string" && body.code.length <= 64 ? withTenant(tenant, () => scanned(body.code as string, clientIp(request))) : null;
  if (!answer) {
    limited(wrong, 60, 60_000);
    return NextResponse.json({ message: "This voucher was not found. It may have been deleted. Ask the shop for another one." }, { status: 404 });
  }
  return NextResponse.json(answer, { headers: { "Cache-Control": "no-store" } });
}
