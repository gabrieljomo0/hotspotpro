import { NextResponse } from "next/server";
import { contactBook, inviteContacts, inviteLinks } from "@/server/groupInvites";
import { limited } from "@/server/limit";
import { isDenied, requireSuper } from "@/server/superGuard";

// Super admin -> Contacts.
//   GET            everyone with an account (owners, agents, installers) and which group links are set
//   POST { ids }   text the WhatsApp group link to these people (those who have it already are skipped)
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const links = inviteLinks();
  return NextResponse.json(
    { contacts: contactBook(), groups: { owner: !!links.owner, agent: !!links.agent, installer: !!links.installer } },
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
