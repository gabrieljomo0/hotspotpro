import { recordLineStates } from "@/server/control";
import { LINE_STATES, type LineState } from "@/server/multiWan";

const TOKEN = /^[A-Za-z0-9_-]{8,128}$/;

// The router says how each of its internet lines is doing: ?s=ether1:up,ether2:dead (see lineReportLines).
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (TOKEN.test(token)) {
    const states = (new URL(request.url).searchParams.get("s") ?? "")
      .split(",")
      .map((part) => part.split(":"))
      .filter(([port, state]) => /^[A-Za-z][A-Za-z0-9._-]{0,30}$/.test(port ?? "") && LINE_STATES.includes(state as LineState))
      .map(([port, state]) => ({ port, state: state as LineState }))
      .slice(0, 16);
    if (states.length > 0) recordLineStates(token, states);
  }
  return new Response("ok", { headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });
}
