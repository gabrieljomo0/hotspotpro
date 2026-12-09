import { NextResponse } from "next/server";
import { dashboardFor } from "@/server/learning";
import { requireLearner } from "@/server/learnerGuard";

// GET: the signed-in learner, every course with their place on it, and the lessons they can open.
export async function GET(request: Request) {
  const who = requireLearner(request);
  if ("denied" in who) return who.denied;
  return NextResponse.json(dashboardFor(who.learner), { headers: { "cache-control": "no-store" } });
}
