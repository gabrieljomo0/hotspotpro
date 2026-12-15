import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { limited } from "@/server/limit";
import { aiSupportConfigured, askAiSupport, cleanConversation } from "@/server/aiSupport";

// Business dashboard → sidebar → AI support. Signed-in people only.
// GET tells the chat whether AI support is switched on; POST answers a question.
export async function GET(request: Request) {
  if (!sessionFromRequest(request)) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  return NextResponse.json({ configured: aiSupportConfigured() }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const session = sessionFromRequest(request);
  if (!session) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  if (!aiSupportConfigured()) {
    return NextResponse.json({
      configured: false,
      reply: "AI support isn't switched on yet. Please use Contact Support to reach the HotspotPro team.",
    });
  }
  const who = `${session.tid ?? "-"}:${session.sub}`;
  if (limited(`ai:${who}`, 15, 10 * 60_000) || limited(`ai-day:${session.tid ?? session.sub}`, 200, 24 * 60 * 60_000)) {
    return NextResponse.json({ message: "You've asked a lot of questions in a short time. Please wait a few minutes." }, { status: 429 });
  }
  const body = (await request.json().catch(() => null)) as { messages?: unknown } | null;
  const turns = cleanConversation(body?.messages);
  if (!turns) return NextResponse.json({ message: "Please type a question." }, { status: 400 });
  const reply = await askAiSupport(turns);
  return NextResponse.json({ configured: true, reply }, { headers: { "cache-control": "no-store" } });
}
