import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { routerReport } from "@/server/routerReport";

// Admin: one router's full report (?ip=<the router's ip as shown in the app>): every sale, logins and router events.
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Admin only." }, { status: 401 });
  const ip = (new URL(request.url).searchParams.get("ip") ?? "").slice(0, 200);
  if (!ip) return NextResponse.json({ message: "Which router? Add ?ip=" }, { status: 400 });
  return NextResponse.json(routerReport(ip), { headers: { "Cache-Control": "no-store" } });
}
