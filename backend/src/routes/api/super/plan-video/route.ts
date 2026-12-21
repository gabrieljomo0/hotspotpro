import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { planVideoLink } from "@/server/supabaseRemote";

// Super admin → Hotspot plans: GET ?path= — a link to watch a video someone sent with their plan (valid 1 hour).
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const path = new URL(request.url).searchParams.get("path") ?? "";
  const url = await planVideoLink(path);
  if (!url) return NextResponse.json({ message: "That video can't be opened." }, { status: 404 });
  return NextResponse.json({ url });
}
