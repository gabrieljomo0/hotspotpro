import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { addAudit } from "@/server/store";
import { listBuilders, moveBuilderUp, removeBuilder, saveBuilder, setBuilderStatus } from "@/server/builders";

// Super admin → Our team (the people who build the system). GET: everyone.
// POST { action: "save", person } | { action: "status", id, status } | { action: "up", id } | { action: "remove", id }
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  return NextResponse.json({ builders: listBuilders() });
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { action?: string; id?: unknown; status?: unknown; person?: unknown };
  const id = typeof body.id === "string" ? body.id : "";
  const gone = () => NextResponse.json({ message: "That person is no longer on the list." }, { status: 404 });
  const log = (text: string) => addAudit({ type: "site", text, actor: guard.email });
  if (body.action === "save") {
    const r = saveBuilder((body.person ?? {}) as Record<string, unknown>);
    if ("error" in r) return NextResponse.json({ message: r.error }, { status: 400 });
    log(`Our team: saved ${r.builder.name}`);
  } else if (body.action === "status") {
    const b = setBuilderStatus(id, body.status);
    if (!b) return gone();
    log(`Our team: ${b.name} is now ${b.status}`);
  } else if (body.action === "up") {
    moveBuilderUp(id);
  } else if (body.action === "remove") {
    const b = removeBuilder(id);
    if (!b) return gone();
    log(`Our team: removed ${b.name}`);
  } else {
    return NextResponse.json({ message: "Unknown action." }, { status: 400 });
  }
  return NextResponse.json({ builders: listBuilders() });
}
