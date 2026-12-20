import { NextResponse } from "next/server";
import { renewedSessionFromRequest, sessionCookie } from "@/server/auth";

// The signed-in person is using the site (the page sends this every few minutes while they click,
// type or scroll; background refreshes don't). Renews their "last active" time so they are not signed
// out for being idle (see IDLE_SECONDS in auth.ts).
export async function POST(request: Request) {
  const token = renewedSessionFromRequest(request);
  if (!token) return NextResponse.json({ authenticated: false }, { status: 401 });
  const response = NextResponse.json({ success: true });
  response.cookies.set(sessionCookie(token));
  return response;
}
