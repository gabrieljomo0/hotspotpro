import { NextResponse } from "next/server";
import { verifyCoursePayment } from "@/server/learning";
import { requireLearner } from "@/server/learnerGuard";

// GET ?reference=…: after Paystack sends the learner back, check the payment and open the course.
export async function GET(request: Request) {
  const who = requireLearner(request);
  if ("denied" in who) return who.denied;
  const reference = new URL(request.url).searchParams.get("reference") ?? "";
  const result = await verifyCoursePayment(who.learner.id, reference);
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  return NextResponse.json(result);
}
