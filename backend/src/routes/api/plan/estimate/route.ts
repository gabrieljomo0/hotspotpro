import { NextResponse } from "next/server";
import { clientIp, limited } from "@/server/limit";
import { createEstimate } from "@/server/hotspotPlan";

// Public: POST — make a numbered invoice (estimate). { name, phone, email?, location? } plus one of:
//   { typeId, users, distance } (worked out), { mode: "package", packageId, aps } or { mode: "custom", items: [{ key, qty }] }.
export async function POST(request: Request) {
  if (limited(`estimate|${clientIp(request)}`, 10, 10 * 60 * 1000)) {
    return NextResponse.json({ message: "Too many invoices from here. Wait a few minutes." }, { status: 429 });
  }
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const result = createEstimate(body);
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  return NextResponse.json(result);
}
