import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { listAudit } from "@/server/store";

// Owner: the last sign-ins to this business (owner, staff and agents), newest first, from the audit log.
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin" || session.st || !session.tid) return NextResponse.json({ message: "Owner only." }, { status: 401 });
  const rows = listAudit(5000, session.tid)
    .filter((e) => e.type === "sign-in")
    .slice(0, 50)
    .map((e) => ({ id: e.id, at: e.at, who: e.actor ?? "", role: /as (\w+)$/.exec(e.text)?.[1] ?? "", ip: e.ip ?? "" }));
  return NextResponse.json({ signIns: rows });
}
