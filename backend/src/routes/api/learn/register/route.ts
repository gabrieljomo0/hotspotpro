import { NextResponse } from "next/server";
import { createLearnerToken, learnerCookie } from "@/server/auth";
import { atLimit, clientIp, limited } from "@/server/limit";
import { welcomeAccount } from "@/server/groupInvites";
import { registerLearner } from "@/server/learning";

// POST { name, login (a phone number or an email), password, language? }: open a learning account and sign in to it.
export async function POST(request: Request) {
  // A whole class can share one address: typing mistakes get plenty of room, new accounts less.
  const ip = clientIp(request), TEN_MINUTES = 10 * 60_000;
  if (limited(`learn-signup|${ip}`, 100, TEN_MINUTES) || atLimit(`learn-new|${ip}`, 40, TEN_MINUTES)) return NextResponse.json({ message: "Too many sign-ups from here. Try again in a few minutes." }, { status: 429 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const result = await registerLearner(body);
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  limited(`learn-new|${ip}`, 40, TEN_MINUTES);
  const { name, phone, email } = result.learner;
  void welcomeAccount("learner", { name, phone: phone ?? "", email, business: "" }).catch(() => undefined);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(learnerCookie(createLearnerToken(result.learner.id)));
  return response;
}
