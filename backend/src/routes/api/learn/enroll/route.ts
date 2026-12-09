import { NextResponse } from "next/server";
import { enroll } from "@/server/learning";
import { requireLearner } from "@/server/learnerGuard";
import { portalOrigin, publicOrigin } from "@/server/provision";

// POST { courseId }: join a course. Free ones open at once; paid ones return a Paystack checkout link.
export async function POST(request: Request) {
  const who = requireLearner(request);
  if ("denied" in who) return who.denied;
  const body = (await request.json().catch(() => ({}))) as { courseId?: unknown };
  const courseId = typeof body.courseId === "string" ? body.courseId : "";
  const site = portalOrigin(publicOrigin(request));
  const result = await enroll(who.learner, courseId, `${site}/learn/dashboard?paystack=1&course=${encodeURIComponent(courseId)}`);
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  return NextResponse.json(result);
}
