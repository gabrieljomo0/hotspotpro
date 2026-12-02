import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { customerContacts, winbackSettings } from "@/server/community";

// Owner: every number from paid online purchases (buyers and the people they bought for), with
// purchases, spending, last purchase and whether they said yes to offers.
export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return NextResponse.json({ message: "Admin only." }, { status: 401 });
  return NextResponse.json({ contacts: customerContacts(), winback: winbackSettings() }, { headers: { "Cache-Control": "no-store" } });
}
