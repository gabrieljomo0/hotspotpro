import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { lastPeriod, sendSummary, type Summary } from "@/server/agentSummary";
import { list } from "@/server/packages";
import { getState } from "@/server/store";

// Owner: agents' sales summaries.
//   GET  -> the latest summaries (SMS sent / failed, WhatsApp ready to send)
//   POST { agentId, period: "weekly" | "monthly" } -> send that agent the last finished week or month now
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin" || session.st) return NextResponse.json({ message: "Owner only." }, { status: 401 });
  return NextResponse.json({ summaries: ((getState("agentSummaries")?.value as Summary[] | undefined) ?? []).slice(0, 100) });
}

export async function POST(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin" || session.st) return NextResponse.json({ message: "Owner only." }, { status: 401 });
  const b = (await request.json().catch(() => ({}))) as { agentId?: string; period?: string };
  const agent = list<{ id: string; name: string; isDefault?: boolean; phone?: string | null; settings?: Record<string, string> }>("agents").find((a) => a.id === b.agentId && !a.isDefault);
  if (!agent) return NextResponse.json({ message: "Unknown agent." }, { status: 404 });
  const rows = await sendSummary(agent, lastPeriod(b.period === "monthly" ? "monthly" : "weekly"));
  if (!rows.length) return NextResponse.json({ message: `${agent.name} has no phone number.` }, { status: 400 });
  return NextResponse.json({ summaries: rows });
}
