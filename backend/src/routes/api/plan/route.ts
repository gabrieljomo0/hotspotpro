import { NextResponse } from "next/server";
import { publicPlan } from "@/server/hotspotPlan";

// Public: GET what the Hotspot Plan page needs (prices, kinds of hotspot, ready-made setups, items to pick).
// ?parts=1 adds every item for "Build my own setup".
export async function GET(request: Request) {
  return NextResponse.json(publicPlan(new URL(request.url).searchParams.get("parts") === "1"));
}
