import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { MAX_FILE, ownerTickets, readChatFile, saveChatFile } from "@/server/chat";
import { currentTenantId } from "@/server/store";

// A picture, voice note or short video for a message (agents, business owners and the super admin).
//   POST (the file as the body, its type as Content-Type) -> { id }
//   GET ?id=<tenantId>/<uuid> -> the file (only for the same business, or the super admin)
const ALLOWED = /^(image\/(jpeg|png|webp|gif)|audio\/(webm|ogg|mpeg|mp4|wav|x-m4a|aac)|video\/(mp4|webm|quicktime)|application\/pdf)(;.*)?$/;

export async function POST(request: Request) {
  const session = sessionFromRequest(request);
  // A super admin replying to a ticket: the file belongs to that ticket's business, so its owner can open it.
  const ticketId = new URL(request.url).searchParams.get("ticket");
  const ticket = session?.sup && ticketId ? ownerTickets().find((t) => t.id === ticketId) : null;
  const tenantId = ticket?.tenantId ?? currentTenantId();
  if (!session || !tenantId) return NextResponse.json({ message: "Not signed in." }, { status: 401 });
  const type = (request.headers.get("content-type") ?? "").toLowerCase();
  if (!ALLOWED.test(type)) return NextResponse.json({ message: "Send a picture, voice note, short video or PDF." }, { status: 400 });
  const bytes = Buffer.from(await request.arrayBuffer());
  if (!bytes.length) return NextResponse.json({ message: "The file is empty." }, { status: 400 });
  if (bytes.length > MAX_FILE) return NextResponse.json({ message: "That file is too big (4 MB at most)." }, { status: 413 });
  const id = await saveChatFile(tenantId, bytes, type.split(";")[0]);
  if (!id) return NextResponse.json({ message: "Could not save the file. Try again." }, { status: 502 });
  return NextResponse.json({ id });
}

export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session) return new Response("Not signed in", { status: 401 });
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const owner = id.split("/")[0];
  if (!session.sup && owner !== currentTenantId()) return new Response("Not found", { status: 404 });
  const file = await readChatFile(id);
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file.bytes), { headers: { "content-type": file.type, "cache-control": "private, max-age=86400" } });
}
