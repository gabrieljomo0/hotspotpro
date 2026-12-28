import { NextResponse } from "next/server";
import { canWrite } from "@/server/access";
import { sessionFromRequest } from "@/server/auth";
import { isOwnerText, ownerTextsView, setOwnerText } from "@/server/ownerTexts";

// Texts to the owner about their own business.   GET -> the list   POST { key, on } -> switch one kind on or off
const allowed = (request: Request) => {
  const session = sessionFromRequest(request);
  return session && session.role === "admin" && canWrite(session, "notificationSettings") ? session : null;
};
const no = () => NextResponse.json({ message: "Only the business owner can see this." }, { status: 403 });

export async function GET(request: Request) {
  return allowed(request) ? NextResponse.json(ownerTextsView(), { headers: { "Cache-Control": "no-store" } }) : no();
}
export async function POST(request: Request) {
  const session = allowed(request);
  if (!session || session.ro) return no();
  const body = (await request.json().catch(() => ({}))) as { key?: unknown; on?: unknown };
  if (!isOwnerText(body.key) || body.key === "routers") return NextResponse.json({ message: "Unknown text." }, { status: 400 });
  setOwnerText(body.key, body.on === true, `admin:${session.sub}`);
  return NextResponse.json(ownerTextsView());
}
