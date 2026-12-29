import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { canRead, readOnlyKeys, redactForRead, stateScope } from "@/server/access";
import { isHandedOverClient } from "@/server/installerAccess";
import { currentTenantId, deleteAllState, getAllState, getTenant } from "@/server/store";
import { waitForChange } from "@/server/changeWait";
import { onlySmallSince } from "@/server/smallChange";

// GET /api/state            -> every saved slice (used when the app loads)
// GET /api/state?since=<n>  -> only slices changed after change-number n
//                  &wait=1   -> with nothing new, the answer waits up to 25 seconds for a change
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  const query = new URL(request.url).searchParams;
  const since = Number(query.get("since") ?? 0) || 0;
  let { seq, docs } = getAllState(since);
  let waited: boolean | undefined;
  // A router's processor and memory figures alone can wait for real news too, a little shorter.
  const small = seq > since && onlySmallSince(currentTenantId()!, since, seq);
  if (since && query.get("wait") === "1" && (seq <= since || small)) {
    waited = await waitForChange(currentTenantId()!, small ? 15_000 : 25_000);
    ({ seq, docs } = getAllState(since));
  }
  const visible: typeof docs = {};
  for (const [key, doc] of Object.entries(docs)) {
    if (canRead(session, key)) visible[key] = { ...doc, value: redactForRead(session, key, doc.value) };
  }
  // "scope" says whose data this is (business + who is signed in); the browser clears its own cached copy when it changes.
  const scope = stateScope(session);
  // System users, agents and installers: lists they may not change, so their dashboard doesn't try (and get refused).
  const readOnly = (session.st || session.role !== "admin" || (!session.via && !session.sup && isHandedOverClient(getTenant(session.tid ?? "")))) && !since ? readOnlyKeys(session, Object.keys(docs)) : undefined;
  return NextResponse.json({ seq, docs: visible, scope, readOnly, waited }, { headers: { "Cache-Control": "no-store" } });
}

// DELETE /api/state -> admin wipes every saved slice (Settings -> Start over).
export async function DELETE(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Admin only." }, { status: 401 });
  deleteAllState();
  return NextResponse.json({ success: true });
}
