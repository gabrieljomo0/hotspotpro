import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { businessGroups, cleanGroupLink, platformGroups } from "@/server/community";
import { getState, setState } from "@/server/store";

// The WhatsApp groups for the person signed in:
//   owner  -> the business owners' group (platform) and their own business's groups (to manage)
//   agent  -> their business's agents group
//   installer -> the installers' group (platform)
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session) return NextResponse.json({ message: "Sign in first." }, { status: 401 });
  const platform = platformGroups();
  const business = businessGroups();
  if (session.role === "admin") return NextResponse.json({ join: platform.owners || null, business });
  if (session.role === "agent") return NextResponse.json({ join: business.agents || null });
  return NextResponse.json({ join: platform.installers || null });
}

// Owner: save this business's customers / agents group links.  { customers, agents }
export async function PUT(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Admin only." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { customers?: string; agents?: string };
  const next = { ...((getState("communityLinks")?.value ?? {}) as Record<string, string>) };
  for (const key of ["customers", "agents"] as const) {
    if (typeof body[key] !== "string") continue;
    const link = cleanGroupLink(body[key]);
    if (body[key]!.trim() && !link) return NextResponse.json({ message: "Use the group's invite link, like https://chat.whatsapp.com/AbC123…" }, { status: 400 });
    next[key] = link;
  }
  setState("communityLinks", next, `admin:${session.sub}`);
  return NextResponse.json({ business: businessGroups() });
}
