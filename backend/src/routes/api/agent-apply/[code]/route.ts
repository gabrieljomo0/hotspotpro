import { NextResponse } from "next/server";
import { said, tellOwner } from "@/server/ownerTexts";
import { hashPassword } from "@/server/auth";
import { clientIp, limited } from "@/server/limit";
import { addAudit, forEachTenant, getState, setState } from "@/server/store";

// Public: the second part of an agent application, opened from the link sent by SMS.
//   GET  -> { name, phone, email, business }       (only while the link is valid)
//   POST -> finish: { username, password, whatsapp, location, idFrontImage, idBackImage, faceCaptureImage, ... }

type Row = Record<string, unknown> & { id: string; name?: string; phone?: string; email?: string; status?: string; username?: string; applicationToken?: string; applicationExpiresMs?: number };

const CODE = /^[A-Za-z0-9_-]{16,40}$/;
const clean = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);

function find(code: string): { tenantId: string; row: Row; business: string } | null {
  let hit: { tenantId: string; row: Row; business: string } | null = null;
  forEachTenant((tenant) => {
    if (hit) return;
    const agents = getState("agents")?.value;
    if (!Array.isArray(agents)) return;
    const row = (agents as Row[]).find((a) => a && a.applicationToken === code && a.status === "Incomplete" && Number(a.applicationExpiresMs ?? 0) > Date.now());
    if (row) hit = { tenantId: tenant.id, row, business: ((getState("branding")?.value ?? {}) as { businessName?: string }).businessName || tenant.name };
  });
  return hit;
}

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  if (limited(`agentapp|${clientIp(request)}`, 30, 60_000)) return NextResponse.json({ message: "Too many requests." }, { status: 429 });
  const { code } = await params;
  const hit = CODE.test(code) ? find(code) : null;
  if (!hit) return NextResponse.json({ message: "This link has expired or was already used. Apply again from the WiFi login page." }, { status: 404 });
  return NextResponse.json({ name: hit.row.name ?? "", phone: hit.row.phone ?? "", email: hit.row.email ?? "", business: hit.business });
}

export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  if (limited(`agentapp-post|${clientIp(request)}`, 10, 60_000)) return NextResponse.json({ message: "Too many attempts. Wait a minute." }, { status: 429 });
  const { code } = await params;
  const hit = CODE.test(code) ? find(code) : null;
  if (!hit) return NextResponse.json({ message: "This link has expired or was already used. Apply again from the WiFi login page." }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const username = clean(body.username, 40).toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 32);
  const password = clean(body.password, 64);
  const whatsapp = clean(body.whatsapp, 40).replace(/[^0-9+]/g, "");
  const location = clean(body.location, 120);
  const image = (v: unknown) => (typeof v === "string" && /^data:image\/(png|jpe?g|webp);base64,/.test(v) ? v.slice(0, 900_000) : undefined);
  const idFront = image(body.idFrontImage);
  const idBack = image(body.idBackImage);
  const face = image(body.faceCaptureImage);
  if (username.length < 3) return NextResponse.json({ message: "Choose a username of at least 3 letters or numbers." }, { status: 400 });
  if (password.length < 6) return NextResponse.json({ message: "Choose a password with at least 6 characters." }, { status: 400 });
  if (location.length < 2) return NextResponse.json({ message: "Enter your town or area." }, { status: 400 });
  if (!idFront || !idBack) return NextResponse.json({ message: "Add photos of the front and back of your ID card." }, { status: 400 });
  if (!face) return NextResponse.json({ message: "Add a selfie so the owner can confirm it is you." }, { status: 400 });

  return forEachTenant((tenant) => {
    if (tenant.id !== hit.tenantId) return null;
    const agents = (getState("agents")?.value as Row[]) ?? [];
    if (agents.some((a) => a.id !== hit.row.id && String(a.username ?? "").toLowerCase() === username)) {
      return NextResponse.json({ message: "That username is taken. Choose another." }, { status: 409 });
    }
    const done: Row = {
      ...hit.row,
      username,
      password: hashPassword(password),
      whatsapp: whatsapp || hit.row.phone || null,
      location,
      idFrontFileName: "id-front.jpg",
      idBackFileName: "id-back.jpg",
      faceCaptureFileName: "selfie.jpg",
      status: "Pending",
      applicationToken: undefined,
      applicationExpiresMs: undefined,
    };
    setState("agents", agents.map((a) => (a.id === hit.row.id ? done : a)), "portal");
    const files = (getState("applicationFiles")?.value as Record<string, unknown>) || {};
    setState("applicationFiles", { ...files, [hit.row.id]: { idFront, idBack, face } }, "portal");
    const requests = Array.isArray(getState("approvalRequests")?.value) ? (getState("approvalRequests")!.value as Record<string, unknown>[]) : [];
    setState("approvalRequests", [
      {
        id: `appr-${Date.now()}`,
        type: "New Agent",
        agentId: hit.row.id,
        agentName: hit.row.name ?? username,
        summary: `New agent "${hit.row.name ?? username}" finished their application (phone ${hit.row.phone ?? "-"}).`,
        status: "Pending",
        createdAt: new Date().toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }),
        decidedAt: null,
        decidedBy: null,
        reason: null,
      },
      ...requests,
    ].slice(0, 200), "portal");
    addAudit({ type: "agent-application", text: `${hit.row.name ?? username} finished their agent application`, tenantId: tenant.id, actor: "portal" });
    tellOwner("agentApplied", `HotspotPro: ${said(hit.row.name) || "Someone"} wants to be your agent. Open Agents on your dashboard to approve or refuse.`);
    return NextResponse.json({ ok: true, business: hit.business });
  }).find(Boolean) ?? NextResponse.json({ message: "Could not save. Try again." }, { status: 500 });
}
