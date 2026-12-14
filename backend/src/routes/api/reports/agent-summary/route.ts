import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { deliverToAgent, periodFor, sendSummary, type Summary } from "@/server/agentSummary";
import { list } from "@/server/packages";
import { getState } from "@/server/store";

// Owner: agents' sales summaries.
//   GET  -> the latest summaries (SMS sent / failed, WhatsApp ready to send)
//   POST { agentId, period: "weekly" | "monthly" | "yearly" | "date" } -> send that agent the last finished
//        week / month / year now ("date": everything since their last summary)
//   POST { agentId, message, channel: "sms" | "whatsapp" | "both" } -> send that agent your own short message
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin" || session.st) return NextResponse.json({ message: "Owner only." }, { status: 401 });
  return NextResponse.json({ summaries: ((getState("agentSummaries")?.value as Summary[] | undefined) ?? []).slice(0, 100) });
}

export async function POST(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin" || session.st) return NextResponse.json({ message: "Owner only." }, { status: 401 });
  const b = (await request.json().catch(() => ({}))) as { agentId?: string; period?: string; message?: string; channel?: string };
  const agent = list<{ id: string; name: string; isDefault?: boolean; phone?: string | null; settings?: Record<string, string> }>("agents").find((a) => a.id === b.agentId && !a.isDefault);
  if (!agent) return NextResponse.json({ message: "Unknown agent." }, { status: 404 });
  let rows: Summary[];
  if (typeof b.message === "string") {
    const text = b.message.trim().slice(0, 640);
    if (!text) return NextResponse.json({ message: "Type a message first." }, { status: 400 });
    const channel = b.channel === "whatsapp" || b.channel === "both" ? b.channel : "sms";
    rows = await deliverToAgent(agent, text, "Message", channel);
  } else {
    const period = periodFor(agent, b.period);
    if (!period) return NextResponse.json({ message: "Pick a date first." }, { status: 400 });
    rows = await sendSummary(agent, period);
  }
  if (!rows.length) return NextResponse.json({ message: `No number for ${agent.name}. Add one under Settings → Numbers for messages.` }, { status: 400 });
  return NextResponse.json({ summaries: rows });
}
