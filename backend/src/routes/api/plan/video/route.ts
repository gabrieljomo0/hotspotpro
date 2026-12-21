import { NextResponse } from "next/server";
import { clientIp, limited } from "@/server/limit";
import { MAX_PLAN_VIDEO, signPlanVideoUpload } from "@/server/supabaseRemote";
import { siteView } from "@/server/siteSettings";

// Public: POST { type: "video/mp4", size } — a one-time link to upload one short video of the place
// (Hotspot Plan page). The phone PUTs the file there, then sends the returned path with the invoice.
const EXT: Record<string, string> = { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "video/3gpp": "3gp", "video/x-m4v": "m4v" };

export async function POST(request: Request) {
  if (!siteView().nav.plan) return NextResponse.json({ message: "Hotspot Plan is closed right now." }, { status: 404 });
  if (limited(`plan-video|${clientIp(request)}`, 6, 60 * 60 * 1000)) {
    return NextResponse.json({ message: "Too many videos from here. Try again in an hour." }, { status: 429 });
  }
  const body = (await request.json().catch(() => ({}))) as { type?: unknown; size?: unknown };
  const ext = EXT[String(body.type)];
  if (!ext) return NextResponse.json({ message: "Send an MP4, MOV, WebM or 3GP video." }, { status: 400 });
  if (!(Number(body.size) > 0 && Number(body.size) <= MAX_PLAN_VIDEO)) return NextResponse.json({ message: "The video must be smaller than 50 MB. Send a shorter one." }, { status: 400 });
  const signed = await signPlanVideoUpload(ext);
  if (!signed) return NextResponse.json({ message: "Videos can't be sent right now. Paste a link instead." }, { status: 503 });
  return NextResponse.json(signed);
}
