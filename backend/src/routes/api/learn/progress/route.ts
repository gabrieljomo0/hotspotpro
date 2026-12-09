import { NextResponse } from "next/server";
import { markLesson } from "@/server/learning";
import { requireLearner } from "@/server/learnerGuard";

// POST { courseId, lessonId, done }: tick a lesson done (or not).
export async function POST(request: Request) {
  const who = requireLearner(request);
  if ("denied" in who) return who.denied;
  const body = (await request.json().catch(() => ({}))) as { courseId?: unknown; lessonId?: unknown; done?: unknown };
  const result = markLesson(who.learner.id, String(body.courseId ?? ""), String(body.lessonId ?? ""), body.done === true);
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  return NextResponse.json({ done: result.enrolment.done ?? [] });
}
