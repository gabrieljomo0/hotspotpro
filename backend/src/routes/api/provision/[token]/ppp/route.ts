import { notePppOnline } from "@/server/pppoe";

const TOKEN = /^[A-Za-z0-9_-]{8,128}$/;

// The router's check-in reports who is dialled in over PPPoE (?users=a,b), for the PPPoE customers list.
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!TOKEN.test(token)) return new Response("0", { headers: { "Content-Type": "text/plain" } });
  const users = (new URL(request.url).searchParams.get("users") ?? "")
    .split(",")
    .map((u) => u.trim())
    .filter((u) => /^[A-Za-z0-9._@-]{1,32}$/.test(u))
    .slice(0, 200);
  notePppOnline(token, users);
  return new Response("1", { headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });
}
