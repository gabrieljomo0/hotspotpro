import { NextResponse } from "next/server";
import { clientIp, limited } from "@/server/limit";
import { subscribe } from "@/server/subscribers";

// Public: POST { name, email?, phone?, topics: string[] } — subscribe to updates (Subscribe page).
export async function POST(request: Request) {
  if (limited(`subscribe|${clientIp(request)}`, 8, 10 * 60 * 1000)) {
    return NextResponse.json({ message: "Too many tries from here. Wait a few minutes." }, { status: 429 });
  }
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const result = subscribe(body);
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  return NextResponse.json(result);
}
