import { NextResponse } from "next/server";
import { publicBusiness, publicPagesOn, tenantByHandle } from "@/server/handle";

// Public: a business's page by its web address name. Only while the super admin has public pages switched on.
export async function GET(_request: Request, { params }: { params: Promise<{ handle: string }> }) {
  if (!publicPagesOn()) return NextResponse.json({ message: "Business pages are not open yet." }, { status: 404 });
  const { handle } = await params;
  const tenant = tenantByHandle(handle);
  if (!tenant) return NextResponse.json({ message: "No business uses that address." }, { status: 404 });
  return NextResponse.json(publicBusiness(tenant), { headers: { "Cache-Control": "no-store" } });
}
