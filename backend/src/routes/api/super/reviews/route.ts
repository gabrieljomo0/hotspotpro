import { NextResponse } from "next/server";
import { decideReview, listReviews } from "@/server/deviceReviews";
import { addAudit, listAccounts } from "@/server/store";
import { isDenied, requireSuper } from "@/server/superGuard";

// Super admin → Device reviews. GET: every review. POST { action: "approve" | "reject" | "remove", id }.
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const accounts = new Map(listAccounts().map((a) => [a.id, a]));
  return NextResponse.json({ reviews: listReviews().map((r) => ({ ...r, business: accounts.get(r.accountId)?.businessName ?? "", phone: accounts.get(r.accountId)?.phone ?? "" })) });
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const { action, id } = (await request.json().catch(() => ({}))) as { action?: string; id?: string };
  if ((action !== "approve" && action !== "reject" && action !== "remove") || typeof id !== "string") return NextResponse.json({ message: "Unknown action." }, { status: 400 });
  if (!decideReview(id, action)) return NextResponse.json({ message: "Not found." }, { status: 404 });
  addAudit({ type: "site", text: `Device review: ${action}`, actor: guard.email });
  return NextResponse.json({ ok: true });
}
