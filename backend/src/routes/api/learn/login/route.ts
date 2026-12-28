import { NextResponse } from "next/server";
import { clearAttempts, createLearnerToken, learnerCookie, recordFailedAttempt, tooManyAttempts } from "@/server/auth";
import { clientIp } from "@/server/limit";
import { signInLearner } from "@/server/learning";

// POST { login, password }: login is a phone number or an email. Sign in to a learning account (not a business account).
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { login?: unknown; email?: unknown; password?: unknown };
  const login = body.login ?? body.email;
  const key = `learn|${String(login ?? "").trim().toLowerCase()}|${clientIp(request)}`;
  if (tooManyAttempts(key)) return NextResponse.json({ message: "Too many attempts. Wait a few minutes and try again." }, { status: 429 });
  const result = signInLearner(login, body.password);
  if ("error" in result) {
    recordFailedAttempt(key);
    return NextResponse.json({ message: result.error }, { status: 401 });
  }
  clearAttempts(key);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(learnerCookie(createLearnerToken(result.learner.id)));
  return response;
}
