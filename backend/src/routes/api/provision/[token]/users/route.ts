import { findRouterByToken } from "@/server/provision";
import { noteEverybody } from "@/server/fastPush";
import { limited } from "@/server/limit";

const TOKEN = /^[A-Za-z0-9_-]{8,128}$/;

// A router with more than 40 customers signed in posts all their names at its check-in: ",NAME1,NAME2,…".
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!TOKEN.test(token) || !findRouterByToken(token)) return new Response("unknown\n", { status: 404 });
  if (limited(`everybody|${token}`, 60, 60_000)) return new Response("slow down\n", { status: 429 });
  const text = (await request.text().catch(() => "")).slice(0, 64_000);
  const users = [...new Set(text.split(",").map((u) => u.trim()).filter((u) => /^[A-Za-z0-9_-]{1,32}$/.test(u)))];
  if (users.length) noteEverybody(token, users);
  return new Response("ok\n", { headers: { "Content-Type": "text/plain" } });
}
