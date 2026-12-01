import { findRouterByToken } from "@/server/provision";
import { addRouterLogs } from "@/server/store";
import { limited } from "@/server/limit";

const TOKEN = /^[A-Za-z0-9_-]{8,128}$/;

// The router posts its newest System → Log lines at check-in: one per line, "time<TAB>topics<TAB>message".
// Lines about HotspotPro's own downloads are dropped, so the check-in itself does not flood the log.
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!TOKEN.test(token) || !findRouterByToken(token)) return new Response("unknown\n", { status: 404 });
  if (limited(`rlog|${token}`, 30, 60_000)) return new Response("slow down\n", { status: 429 });
  let text = "";
  try {
    text = (await request.text()).replace(/\0/g, "").slice(0, 60_000);
  } catch {
    return new Response("bad\n", { status: 400 });
  }
  // RouterOS may send http-data form-encoded; undo that when it looks encoded.
  if (!text.includes("\t") && /%09/i.test(text)) {
    try {
      text = decodeURIComponent(text.replace(/\+/g, " "));
    } catch {
      /* keep as is */
    }
  }
  const lines = text
    .split(/\r?\n/)
    .map((raw) => raw.split("\t"))
    .filter((parts) => parts.length >= 3 && parts[2].trim())
    .map(([time, topics, ...rest]) => ({
      time: time.trim().slice(0, 32),
      topics: topics.trim().replace(/;/g, ",").slice(0, 80),
      message: rest.join(" ").trim().slice(0, 500),
    }))
    .filter((l) => !l.message.includes(`/api/provision/${token}`) && !/hotspotpro-(job-body|job-out|setup|control|ping)/i.test(l.message))
    .slice(0, 200);
  addRouterLogs(token, lines);
  return new Response("ok\n", { headers: { "Content-Type": "text/plain" } });
}
