"use client";

// Photos and video of a ready-made hotspot setup (Super admin → Hotspot plans → Ready-made setups).

import { useState } from "react";
import { Package } from "lucide-react";

/** The YouTube video id in a watch, share, shorts or embed link, if it is one. */
export function youTubeId(url: string) {
  return /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/.exec(url)?.[1] ?? null;
}

export function SetupCover({ photos, alt, className = "h-44" }: { photos?: string[]; alt: string; className?: string }) {
  return photos?.[0] ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={photos[0]} alt={alt} className={`w-full object-cover ${className}`} loading="lazy" />
  ) : (
    <span className={`flex w-full items-center justify-center bg-soft ${className}`}><Package size={36} className="text-faint" /></span>
  );
}

export function SetupGallery({ photos, alt }: { photos: string[]; alt: string }) {
  const [i, setI] = useState(0);
  if (!photos.length) return null;
  return (
    <div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photos[Math.min(i, photos.length - 1)]} alt={alt} className="h-64 w-full rounded-xl object-cover sm:h-80" />
      {photos.length > 1 && (
        <div className="mt-2 flex gap-2">
          {photos.map((ph, k) => (
            <button key={k} type="button" onClick={() => setI(k)} aria-label={`Photo ${k + 1}`} className={`h-14 w-20 overflow-hidden rounded-lg border-2 ${k === i ? "border-ink" : "border-transparent"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={ph} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function SetupVideo({ url, title }: { url: string; title: string }) {
  const yt = youTubeId(url);
  if (yt) {
    return (
      <div className="aspect-video w-full overflow-hidden rounded-xl bg-black">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${yt}`}
          title={title}
          className="h-full w-full"
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          loading="lazy"
        />
      </div>
    );
  }
  if (/\.(mp4|webm|mov)(\?|$)/i.test(url)) {
    return <video src={url} controls preload="metadata" className="w-full rounded-xl bg-black" />;
  }
  return <a href={url} target="_blank" rel="noreferrer" className="text-sm font-bold underline">Watch the video</a>;
}
