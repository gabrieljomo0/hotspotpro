import { announcementVideo } from "@/server/announcements";
import { fetchGreetingVideo } from "@/server/supabaseRemote";

// Public: the short video of one announcement (?announcement=<id>). It comes through our own address because
// a phone on the WiFi login page can only reach us before it has logged in. Parts of the file (Range) are
// passed on: iPhones refuse to play a video without them.
export async function GET(request: Request) {
  const path = announcementVideo(new URL(request.url).searchParams.get("announcement") ?? "");
  const file = path ? await fetchGreetingVideo(path, request.headers.get("range")) : null;
  if (!file) return new Response("Not found", { status: 404 });
  const headers: Record<string, string> = {
    "content-type": path!.endsWith(".webm") ? "video/webm" : "video/mp4",
    "accept-ranges": "bytes",
    "cache-control": "public, max-age=86400",
  };
  for (const name of ["content-length", "content-range"]) {
    const value = file.headers.get(name);
    if (value) headers[name] = value;
  }
  return new Response(file.body, { status: file.status, headers });
}
