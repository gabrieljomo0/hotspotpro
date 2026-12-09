"use client";

// Plays a course video from a link: YouTube, Vimeo and TikTok play inside the page; any other
// link (Skool, Google Drive, Facebook…) opens in a new tab.

import { PlayCircle } from "lucide-react";

/** The embeddable player address for a video link, or null when the site can't be embedded. */
export function embedFor(raw?: string): { src: string; vertical: boolean } | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const host = u.hostname.replace(/^(www|m|vm)\./, "");
    let id = "";
    if (host === "youtu.be") id = u.pathname.slice(1);
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      id = u.searchParams.get("v") || (u.pathname.match(/^\/(?:embed|shorts|live)\/([^/?]+)/)?.[1] ?? "");
      if (id && u.pathname.startsWith("/shorts/") && /^[\w-]{6,20}$/.test(id)) return { src: `https://www.youtube-nocookie.com/embed/${id}`, vertical: true };
    }
    if (id && /^[\w-]{6,20}$/.test(id)) return { src: `https://www.youtube-nocookie.com/embed/${id}`, vertical: false };
    if (host === "vimeo.com") {
      const v = u.pathname.match(/^\/(\d+)/)?.[1];
      if (v) return { src: `https://player.vimeo.com/video/${v}`, vertical: false };
    }
    if (host === "tiktok.com") {
      const v = u.pathname.match(/\/video\/(\d+)/)?.[1];
      if (v) return { src: `https://www.tiktok.com/embed/v2/${v}`, vertical: true };
    }
  } catch {
    /* not a link */
  }
  return null;
}

export function VideoPlayer({ url, title }: { url?: string; title: string }) {
  if (!url) return null;
  const embed = embedFor(url);
  if (!embed) {
    return (
      <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover">
        <PlayCircle size={17} /> Watch the video
      </a>
    );
  }
  return (
    <div className={`overflow-hidden rounded-lg bg-black ${embed.vertical ? "mx-auto aspect-[9/16] max-h-[640px] w-full max-w-[360px]" : "aspect-video w-full"}`}>
      <iframe
        src={embed.src}
        title={title}
        className="h-full w-full"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
      />
    </div>
  );
}
