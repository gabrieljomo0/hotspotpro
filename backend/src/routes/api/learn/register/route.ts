import { NextResponse } from "next/server";
import { createLearnerToken, learnerCookie, recordFailedAttempt, tooManyAttempts } from "@/server/auth";
import { clientIp } from "@/server/limit";
import { welcomeAccount } from "@/server/groupInvites";
import { registerLearner } from "@/server/learning";

// POST { name, login (a phone number or an email), password, language? }: open a learning account and sign in to it.
export async function POST(request: Request) {
  const key = `learn-signup|${clientIp(request)}`;
  if (tooManyAttempts(key)) return NextResponse.json({ message: "Too many sign-ups from here. Try again in a few minutes." }, { status: 429 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const result = registerLearner(body);
  recordFailedAttempt(key); // counts every sign-up, so one address cannot create hundreds
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  const { name, phone, email } = result.learner;
  void welcomeAccount("learner", { name, phone: phone ?? "", email, business: "" }).catch(() => undefined);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(learnerCookie(createLearnerToken(result.learner.id)));
  return response;
}
