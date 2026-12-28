import { NextResponse } from "next/server";
import { courseCode, coursePrompt, promptCourse } from "@/server/learning";
import { requireLearner } from "@/server/learnerGuard";
import { clientIp, limited } from "@/server/limit";

// Paying for a course with a Mobile Money PIN prompt on the learner's phone.
// GET ?course=<id>: how far the payment is. POST { courseId, phone }: send the prompt | { courseId, otp }: the code Telecel sent.
const no = (message: string, status = 400) => NextResponse.json({ message }, { status });
const answer = (state: { status: string; message: string } | { error: string }) => ("error" in state ? no(state.error) : NextResponse.json(state, { headers: { "cache-control": "no-store" } }));

export async function GET(request: Request) {
  const who = requireLearner(request);
  if ("denied" in who) return who.denied;
  if (limited(`learn-pay-look|${who.learner.id}`, 300, 10 * 60_000)) return no("Too many checks. Wait a few minutes.", 429);
  return answer(await coursePrompt(who.learner, new URL(request.url).searchParams.get("course") ?? ""));
}

export async function POST(request: Request) {
  const who = requireLearner(request);
  if ("denied" in who) return who.denied;
  if (limited(`learn-pay|${who.learner.id}`, 10, 10 * 60_000) || limited(`learn-pay|${clientIp(request)}`, 30, 10 * 60_000)) return no("Too many tries. Wait a few minutes.", 429);
  const body = (await request.json().catch(() => ({}))) as { courseId?: unknown; phone?: unknown; otp?: unknown };
  const id = typeof body.courseId === "string" ? body.courseId : "";
  return answer(body.otp !== undefined ? await courseCode(who.learner, id, body.otp) : await promptCourse(who.learner, id, body.phone));
}
