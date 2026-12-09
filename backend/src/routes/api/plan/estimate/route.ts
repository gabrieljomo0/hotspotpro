import { NextResponse } from "next/server";
import { clientIp, limited } from "@/server/limit";
import { createEstimate } from "@/server/hotspotPlan";

// Public: POST { typeId, users, name, phone, email?, location? } — make a numbered invoice (estimate).
export async function POST(request: Request) {
  if (limited(`estimate|${clientIp(request)}`, 10, 10 * 60 * 1000)) {
    return NextResponse.json({ message: "Too many invoices from here. Wait a few minutes." }, { status: 429 });
  }
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const result = createEstimate(body);
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  return NextResponse.json(result);
}
