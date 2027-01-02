import { NextResponse } from "next/server";
import { guardReport, unblock } from "@/server/guard";
import { addAudit } from "@/server/store";
import { isDenied, requireSuper } from "@/server/superGuard";

// Super admin → Settings → Protection: who was turned away.
//   GET              -> { refused, blocked, past }
//   POST { address } -> let an address in again
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  return NextResponse.json(guardReport());
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const { address } = (await request.json().catch(() => ({}))) as { address?: unknown };
  if (typeof address !== "string" || !unblock(address)) return NextResponse.json({ message: "That address is not blocked." }, { status: 404 });
  addAudit({ type: "protection", text: `${guard.email} let the address ${address.slice(0, 60)} in again`, actor: guard.email });
  return NextResponse.json(guardReport());
}
