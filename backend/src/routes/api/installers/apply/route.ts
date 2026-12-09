import { NextResponse } from "next/server";
import { clientIp, limited } from "@/server/limit";
import { applyAsInstaller } from "@/server/certifiedInstallers";

// Public: POST { name, business?, phone, email?, region, town?, brands[], experience?, photoUrl? }.
export async function POST(request: Request) {
  if (limited(`installer-apply|${clientIp(request)}`, 5, 10 * 60 * 1000)) {
    return NextResponse.json({ message: "Too many tries from here. Wait a few minutes." }, { status: 429 });
  }
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const result = applyAsInstaller(body);
  if ("error" in result) return NextResponse.json({ message: result.error }, { status: 400 });
  return NextResponse.json(result);
}
