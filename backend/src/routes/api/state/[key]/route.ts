import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { canRead, canWrite, mergeForWrite, redactForRead, stateScope } from "@/server/access";
import { inviteNewStaff } from "@/server/groupInvites";
import { keepUnpaidRouters } from "@/server/accessGate";
import { keepPaidExtras } from "@/server/pricing";
import { noteRouters } from "@/server/routerSubs";
import { currentTenantId, getState, setState, withTenant } from "@/server/store";
import { tellNewPackages } from "@/server/ownerTexts";
import { applyPatch } from "@/server/statePatch";
import { noteAgentSave } from "@/server/agentActivity";
import { agentMadeVouchers } from "@/server/bellAlerts";

const KEY = /^[A-Za-z0-9_.-]{1,80}$/;
const MAX_BYTES = 20 * 1024 * 1024;

export async function GET(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const session = sessionFromRequest(request);
  if (!session) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  const { key } = await params;
  const doc = KEY.test(key) && canRead(session, key) ? getState(key) : null;
  if (!doc) return NextResponse.json({ message: "Nothing saved under this name." }, { status: 404 });
  return NextResponse.json({ ...doc, value: redactForRead(session, key, doc.value) }, { headers: { "Cache-Control": "no-store" } });
}

// PUT /api/state/<key>   body: { value } (the whole list) or { patch } (only what this screen changed)
export async function PUT(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const session = sessionFromRequest(request);
  if (!session) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  const { key } = await params;
  if (!KEY.test(key)) return NextResponse.json({ message: "Invalid name." }, { status: 400 });
  if (!canWrite(session, key)) return NextResponse.json({ message: "Your account can't change this." }, { status: 403 });
  const text = await request.text();
  if (text.length > MAX_BYTES) return NextResponse.json({ message: "Too large." }, { status: 413 });
  let body: { value?: unknown; patch?: unknown; scope?: string };
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ message: "Invalid JSON." }, { status: 400 });
  }
  if (!("value" in body) && !("patch" in body)) return NextResponse.json({ message: "Missing value." }, { status: 400 });
  // A screen opened before this business was cleared must not put the old data back.
  if (body.scope && body.scope !== stateScope(session)) return NextResponse.json({ message: "This data was cleared. Reload the page." }, { status: 409 });
  const before = getState(key)?.value;
  let value = body.value;
  if ("patch" in body) {
    // On top of the newest list as this person sees it: exactly what an up-to-date screen would have sent.
    value = before === undefined ? undefined : applyPatch(redactForRead(session, key, before), body.patch);
    if (value === undefined) return NextResponse.json({ message: "Your copy is out of date.", resend: true }, { status: 422 });
  }
  const merged = mergeForWrite(session, key, value, before);
  const doc = setState(key, key === "routers" ? keepPaidExtras(currentTenantId(), before, keepUnpaidRouters(before, merged)) : merged, `${session.role}:${session.sub}`);
  if (key === "routers") noteRouters(currentTenantId());
  if (key === "packages") tellNewPackages(before, doc.value);
  // A new agent or installer gets their WhatsApp group link by text (never stops the save).
  try {
    inviteNewStaff(currentTenantId() ?? "", key, before, doc.value);
  } catch (error) {
    console.error("[group invite]", error);
  }
  // What an agent did, for the owner's view of that agent (never stops the save).
  if (session.role === "agent" && !session.st) {
    try {
      noteAgentSave(session.sub, key, before, doc.value);
      // A few seconds later, so the batch they belong to is saved too.
      if (key === "vouchers") {
        const [who, made] = [session.sub, doc.value];
        const tell = () => void agentMadeVouchers(who, before, made).catch((error) => console.error("[agent vouchers]", error));
        setTimeout(() => (session.tid ? withTenant(session.tid, tell) : tell()), 4000).unref();
      }
    } catch (error) {
      console.error("[agent activity]", error);
    }
  }
  return NextResponse.json({ rev: doc.rev, seq: doc.seq, updatedAt: doc.updatedAt });
}
