"use client";

// The landing page's device ratings: the best rated ones with the latest review of each. Everything is on /reviews.

import Link from "next/link";
import { useEffect, useState } from "react";
import { Package } from "lucide-react";

import { Stars } from "./Stars";
import { countText, loadReviews, WRITE_HREF, type RatedDevice } from "./reviews";

export function LandingReviews() {
  const [devices, setDevices] = useState<RatedDevice[] | null>(null);
  useEffect(() => {
    let live = true;
    void loadReviews().then((d) => { if (live && d?.open) setDevices(d.devices); });
    return () => { live = false; };
  }, []);
  if (!devices) return null;
  return (
    <section id="reviews" className="scroll-mt-20 bg-soft py-16" data-testid="landing-reviews">
      <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-3xl font-black tracking-tight md:text-4xl">What installers say about the devices</h2>
            <p className="mt-2 max-w-2xl text-muted">{devices.length ? "Ratings from people who use them every day." : "No device is rated yet. Be the first to tell others what works well and what does not."}</p>
          </div>
          <Link href={WRITE_HREF} className="inline-flex items-center rounded-lg border border-line-strong bg-surface px-5 py-3 text-sm font-bold hover:bg-soft" data-testid="landing-review-write">Rate a device</Link>
        </div>
        {devices.length > 0 && (
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {devices.slice(0, 4).map((d) => (
              <Link key={d.device} href={`/reviews?device=${encodeURIComponent(d.device)}`} className="flex flex-col rounded-2xl border border-line bg-surface p-5 hover:border-line-strong" data-testid="landing-review">
                <span className="flex items-center gap-3">
                  <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-1">
                    {/* eslint-disable-next-line @next/next/no-img-element -- the shop's own pictures */}
                    {d.photoUrl ? <img src={d.photoUrl} alt="" loading="lazy" className="h-full w-full object-contain" /> : <Package size={24} className="text-faint" />}
                  </span>
                  <span className="min-w-0 break-words font-bold leading-5">{d.device}</span>
                </span>
                <span className="mt-3 flex items-center gap-2 text-sm"><Stars value={d.average} /> <b>{d.average}</b> <span className="text-muted">{countText(d.count)}</span></span>
                <span className="mt-3 line-clamp-3 break-words text-sm leading-6 text-ink-2">{d.reviews[0].text}</span>
                <span className="mt-2 text-xs text-muted">{d.reviews[0].name}</span>
              </Link>
            ))}
          </div>
        )}
        {devices.length > 4 && <Link href="/reviews" className="mt-6 inline-block text-sm font-bold underline">See all {devices.length} rated devices</Link>}
      </div>
    </section>
  );
}
