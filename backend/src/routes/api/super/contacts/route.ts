import { NextResponse } from "next/server";
import { limited } from "@/server/limit";
import { isDenied, requireSuper } from "@/server/superGuard";
import { mailConfig } from "@/server/mail";
import { emailAudience, platformContacts, textAudience, type Audience } from "@/server/superContacts";

// Super admin -> Messages.
//   GET                                    account holders, installers, WiFi clients and the WhatsApp group links
//   POST { audience, message, phones? }    text an audience (WiFi clients: only those who agreed to offers)
//   POST { audience, channel: "email", subject, message, emails? }    email an audience
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  return NextResponse.json({ ...platformContacts(), emailReady: mailConfig().ready }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { audience?: string; message?: string; phones?: unknown; channel?: string; subject?: string; emails?: unknown };
  const audience = (["holders", "agents", "installers", "clients"] as const).find((a) => a === body.audience);
  if (!audience) return NextResponse.json({ message: "Choose who to text." }, { status: 400 });
  if (body.channel === "email") {
    const subject = String(body.subject ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
    const text = String(body.message ?? "").trim().slice(0, 5000);
    if (subject.length < 3) return NextResponse.json({ message: "Write the subject first." }, { status: 400 });
    if (text.length < 5) return NextResponse.json({ message: "Write the message first." }, { status: 400 });
    if (!mailConfig().ready) return NextResponse.json({ message: "Email is not set up yet. Set it up under Message setup." }, { status: 400 });
    if (limited(`broadcast|${guard.email}`, 3, 60_000)) return NextResponse.json({ message: "Wait a minute before sending again." }, { status: 429 });
    const emails = Array.isArray(body.emails) ? body.emails.map(String).slice(0, 2000) : undefined;
    return NextResponse.json(await emailAudience(audience, subject, text, guard.email ?? "super admin", emails));
  }
  const message = String(body.message ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 430); // room for the group link the page adds
  if (message.length < 5) return NextResponse.json({ message: "Write the message first." }, { status: 400 });
  const phones = Array.isArray(body.phones) ? body.phones.map(String).slice(0, 2000) : undefined;
  // Writing to people one by one is not a campaign.
  if (phones?.length === 1 ? limited(`text-one|${guard.email}`, 20, 60_000) : limited(`broadcast|${guard.email}`, 3, 60_000)) return NextResponse.json({ message: "Wait a minute before sending again." }, { status: 429 });
  return NextResponse.json(await textAudience(audience as Audience, message, guard.email ?? "super admin", phones));
}
