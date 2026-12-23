import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { canRead, canWrite, mergeForWrite, redactForRead, stateScope } from "@/server/access";
import { inviteNewStaff } from "@/server/groupInvites";
import { keepPaidExtras } from "@/server/pricing";
import { currentTenantId, getState, setState } from "@/server/store";
import { noteAgentSave } from "@/server/agentActivity";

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

// PUT /api/state/<key>   body: { value }
export async function PUT(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const session = sessionFromRequest(request);
  if (!session) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  const { key } = await params;
  if (!KEY.test(key)) return NextResponse.json({ message: "Invalid name." }, { status: 400 });
  if (!canWrite(session, key)) return NextResponse.json({ message: "Your account can't change this." }, { status: 403 });
  const text = await request.text();
  if (text.length > MAX_BYTES) return NextResponse.json({ message: "Too large." }, { status: 413 });
  let body: { value?: unknown; scope?: string };
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ message: "Invalid JSON." }, { status: 400 });
  }
  if (!("value" in body)) return NextResponse.json({ message: "Missing value." }, { status: 400 });
  // A screen opened before this business was cleared must not put the old data back.
  if (body.scope && body.scope !== stateScope(session)) return NextResponse.json({ message: "This data was cleared. Reload the page." }, { status: 409 });
  const before = getState(key)?.value;
  const merged = mergeForWrite(session, key, body.value, before);
  const doc = setState(key, key === "routers" ? keepPaidExtras(currentTenantId(), before, merged) : merged, `${session.role}:${session.sub}`);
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
    } catch (error) {
      console.error("[agent activity]", error);
    }
  }
  return NextResponse.json({ rev: doc.rev, seq: doc.seq, updatedAt: doc.updatedAt });
}
