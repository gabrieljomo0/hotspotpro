import { NextResponse } from "next/server";
import { publicIsp } from "@/server/ispSubscriptions";

// Public: is ISP subscription open, the fee and the providers.
export async function GET() {
  return NextResponse.json(publicIsp(), { headers: { "Cache-Control": "no-store" } });
}
