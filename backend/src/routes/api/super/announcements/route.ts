import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { acceptsPlatformAds } from "@/server/portalAds";
import { addAudit, listTenants } from "@/server/store";
import {
  allAnnouncements, clean, createAnnouncement, deleteAnnouncement, isLive, updateAnnouncement, type AnnouncementInput,
} from "@/server/announcements";

// Super admin → Announcements. GET: every announcement with whether it is showing now.
// POST { action: "create", ...fields } | { action: "update", id, ...fields } | { action: "toggle", id, active } | { action: "delete", id }

const nameOf = (a: { title: string; message: string; sticker?: string }) => a.title || a.message.slice(0, 40) || a.sticker || "picture or video";

export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const now = Date.now();
  return NextResponse.json({ announcements: allAnnouncements().map((a) => ({ ...a, live: isLive(a, now) })), adsAccepted: listTenants().filter((t) => acceptsPlatformAds(t.id)).map((t) => t.name) });
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as AnnouncementInput & { action?: string; id?: string };
  const id = typeof body.id === "string" ? body.id : "";
  const by = guard.email ?? "super admin";

  if (body.action === "create" || body.action === "update") {
    const saved0 = body.action === "update" ? allAnnouncements().find((a) => a.id === id) : undefined;
    const fields = clean({ ...body, keepImage: saved0?.imageUrl });
    if ("error" in fields) return NextResponse.json({ message: fields.error }, { status: 400 });
    if (body.action === "create") {
      const made = createAnnouncement(fields, by);
      addAudit({ type: "announcement", text: `Posted announcement "${nameOf(made)}"`, actor: guard.email });
      return NextResponse.json({ announcement: made });
    }
    const saved = updateAnnouncement(id, { ...fields, active: typeof body.active === "boolean" ? body.active : saved0?.active !== false });
    if (!saved) return NextResponse.json({ message: "That announcement no longer exists." }, { status: 404 });
    addAudit({ type: "announcement", text: `Edited announcement "${nameOf(saved)}"`, actor: guard.email });
    return NextResponse.json({ announcement: saved });
  }
  if (body.action === "toggle") {
    const saved = updateAnnouncement(id, { active: body.active === true });
    if (!saved) return NextResponse.json({ message: "That announcement no longer exists." }, { status: 404 });
    addAudit({ type: "announcement", text: `${saved.active ? "Switched on" : "Stopped"} announcement "${nameOf(saved)}"`, actor: guard.email });
    return NextResponse.json({ announcement: saved });
  }
  if (body.action === "delete") {
    if (!deleteAnnouncement(id)) return NextResponse.json({ message: "That announcement no longer exists." }, { status: 404 });
    addAudit({ type: "announcement", text: "Deleted an announcement", actor: guard.email });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ message: "Unknown action." }, { status: 400 });
}
