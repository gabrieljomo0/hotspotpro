import { NextResponse } from "next/server";
import { contactBook, inviteContacts, inviteLinks } from "@/server/groupInvites";
import { platformSmsReady } from "@/server/installers";
import { limited } from "@/server/limit";
import { mailConfig } from "@/server/mail";
import { isDenied, requireSuper } from "@/server/superGuard";

// Super admin -> Contacts.
//   GET            everyone with an account (owners, agents, installers) which group links are set, and whether SMS and email can be sent
//   POST { ids }   text the WhatsApp group link to these people (those who have it already are skipped)
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const links = inviteLinks();
  return NextResponse.json(
    { contacts: contactBook(), groups: { owner: !!links.owner, agent: !!links.agent, installer: !!links.installer }, ownerLink: links.owner, smsReady: platformSmsReady(), emailReady: mailConfig().ready },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { ids?: unknown };
  const ids = Array.isArray(body.ids) ? body.ids.map(String).slice(0, 5000) : [];
  if (!ids.length) return NextResponse.json({ message: "Choose who to invite." }, { status: 400 });
  if (limited(`invite-contacts|${guard.email}`, 3, 60_000)) return NextResponse.json({ message: "Wait a minute before sending again." }, { status: 429 });
  return NextResponse.json(await inviteContacts(ids, guard.email ?? "super admin"));
}
