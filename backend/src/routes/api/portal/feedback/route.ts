import { NextResponse } from "next/server";
import { ringOwner } from "@/server/bellAlerts";
import { portalConfigFor } from "@/server/hotspotPages";
import { clientIp, limited } from "@/server/limit";
import { logActivity } from "@/server/packages";
import { said, tellOwner } from "@/server/ownerTexts";
import { findRouterByToken } from "@/server/provision";

// Public: the Feedback button on the login page. It goes to the owner's bell and the Activity log.
export async function POST(request: Request) {
  if (limited(`feedback|${clientIp(request)}`, 3, 10 * 60_000)) return NextResponse.json({ message: "Thank you, we have your messages. Try again later." }, { status: 429 });
  const token = (request.headers.get("x-hsp-rt") || "").trim();
  const router = token ? findRouterByToken(token) : null;
  if (!router || portalConfigFor(token, router.ip).showFeedbackButton !== true) return NextResponse.json({ message: "Feedback is off here." }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as { message?: unknown };
  const message = typeof body.message === "string" ? body.message.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 500) : "";
  if (!message) return NextResponse.json({ message: "Type your feedback first." }, { status: 400 });
  const where = String((router as { name?: string }).name ?? router.ip).split(" (")[0];
  const line = `Customer feedback on ${where}: "${message}"`;
  logActivity(line, "User", router.ip);
  ringOwner("customerFeedback", line);
  // Their words stay in the bell: anyone on the WiFi can type them.
  tellOwner("feedback", `HotspotPro: a customer on ${said(where)} sent you feedback. Read it in the bell on your dashboard.`);
  return NextResponse.json({ ok: true });
}
