import { NextResponse } from "next/server";
import { isDenied, requireSuper } from "@/server/superGuard";
import { MAX_GREETING_VIDEO, signGreetingVideoUpload } from "@/server/supabaseRemote";

// Super admin → Announcements: POST { type: "video/mp4", size } — a one-time link to upload one short video.
// The browser PUTs the file there, then saves the announcement with the returned path.
const EXT: Record<string, string> = { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "video/x-m4v": "m4v" };

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as { type?: unknown; size?: unknown };
  const ext = EXT[String(body.type)];
  if (!ext) return NextResponse.json({ message: "Use an MP4, MOV or WebM video." }, { status: 400 });
  if (!(Number(body.size) > 0 && Number(body.size) <= MAX_GREETING_VIDEO)) return NextResponse.json({ message: "The video must be smaller than 20 MB." }, { status: 400 });
  const signed = await signGreetingVideoUpload(ext);
  if (!signed) return NextResponse.json({ message: "Videos can't be uploaded right now." }, { status: 503 });
  return NextResponse.json(signed);
}
