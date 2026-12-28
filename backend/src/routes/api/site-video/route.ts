import { announcementVideo } from "@/server/announcements";
import { greetingVideo } from "@/server/supabaseRemote";

/** At most this much in one answer; the phone asks for the next part by itself. */
const PART = 1024 * 1024;
const PIECE = 64 * 1024;

// Public: the short video of one announcement (?announcement=<id>). It comes through our own address because
// a phone on the WiFi login page can only reach us before it has logged in. Parts of the file (Range) are
// answered: iPhones refuse to play a video without them.
export async function GET(request: Request) {
  const path = announcementVideo(new URL(request.url).searchParams.get("announcement") ?? "");
  const video = path ? await greetingVideo(path) : null;
  if (!video) return new Response("Not found", { status: 404 });
  const size = video.length;
  const headers: Record<string, string> = {
    "content-type": path!.endsWith(".webm") ? "video/webm" : "video/mp4",
    "accept-ranges": "bytes",
    "cache-control": "public, max-age=86400",
  };
  let from = 0, to = size - 1, status = 200;
  const asked = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (asked && (asked[1] || asked[2])) {
    from = asked[1] ? Number(asked[1]) : Math.max(0, size - Number(asked[2]));
    to = Math.min(asked[1] && asked[2] ? Number(asked[2]) : size - 1, size - 1, from + PART - 1);
    if (from > to) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    status = 206;
    headers["content-range"] = `bytes ${from}-${to}/${size}`;
  }
  headers["content-length"] = String(to - from + 1);
  let at = from;
  const body = new ReadableStream<Uint8Array>({
    pull(out) {
      if (at > to) return out.close();
      const next = Math.min(at + PIECE, to + 1);
      // A copy of this small piece only: the kept video itself is never handed over.
      out.enqueue(new Uint8Array(video.subarray(at, next)));
      at = next;
    },
  });
  return new Response(body, { status, headers });
}
