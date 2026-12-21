import { NextResponse } from "next/server";
import { publicPlan } from "@/server/hotspotPlan";

// Public: GET what the Hotspot Plan page needs (prices, kinds of hotspot, ready-made setups, items to pick).
export async function GET() {
  return NextResponse.json(publicPlan());
}
