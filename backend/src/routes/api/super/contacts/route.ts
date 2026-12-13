import { NextResponse } from "next/server";
import { limited } from "@/server/limit";
import { isDenied, requireSuper } from "@/server/superGuard";
import { platformContacts, textAudience, type Audience } from "@/server/superContacts";

// Super admin -> Messages.
//   GET                                    account holders, installers, WiFi clients and the WhatsApp group links
//   POST { audience, message, phones? }    text an audience (WiFi clients: only those who agreed to offers)
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  return NextResponse.json(platformContacts(), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { audience?: string; message?: string; phones?: unknown };
  const audience = (["holders", "installers", "clients"] as const).find((a) => a === body.audience);
  if (!audience) return NextResponse.json({ message: "Choose who to text." }, { status: 400 });
  const message = String(body.message ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 300);
  if (message.length < 5) return NextResponse.json({ message: "Write the message first." }, { status: 400 });
  if (limited(`broadcast|${guard.email}`, 3, 60_000)) return NextResponse.json({ message: "Wait a minute before sending again." }, { status: 429 });
  const phones = Array.isArray(body.phones) ? body.phones.map(String).slice(0, 2000) : undefined;
  return NextResponse.json(await textAudience(audience as Audience, message, guard.email ?? "super admin", phones));
}
