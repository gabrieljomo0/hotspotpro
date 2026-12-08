"use client";

// The strip that shows the super admin's announcements (Super admin → Announcements).
// "site": the public website. "dashboards": inside every business dashboard.
// Several at once: arrows step through them. Closing one hides it in this browser until it is edited.

import Link from "next/link";
import { ChevronLeft, ChevronRight, Megaphone, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

type Announcement = { id: string; title: string; message: string; linkUrl?: string; linkLabel?: string; updatedAt: string };

const HIDDEN_KEY = "hotspotpro:hidden-announcements";
const hiddenKey = (a: Announcement) => `${a.id}@${a.updatedAt}`;

function readHidden(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

export function AnnouncementBar({ audience }: { audience: "site" | "dashboards" }) {
  const [all, setAll] = useState<Announcement[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/announcements?for=${audience}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { announcements: [] }))
      .then((body: { announcements?: Announcement[] }) => {
        if (cancelled) return;
        setHidden(readHidden());
        setAll(Array.isArray(body.announcements) ? body.announcements : []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [audience]);

  const shown = useMemo(() => all.filter((a) => !hidden.includes(hiddenKey(a))), [all, hidden]);
  if (shown.length === 0) return null;
  const current = shown[Math.min(index, shown.length - 1)];

  function close() {
    const next = [...readHidden().slice(-40), hiddenKey(current)];
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
    setHidden(next);
    setIndex(0);
  }

  const external = current.linkUrl && !current.linkUrl.startsWith("/");
  const linkClass = "shrink-0 font-bold underline underline-offset-2";
  const site = audience === "site";

  return (
    <div
      role="region"
      aria-label="Announcement"
      data-testid={`announcement-${audience}`}
      className={site ? "bg-primary text-on-primary" : "border-b border-tint-line bg-tint text-ink"}
    >
      <div className={`mx-auto flex items-center gap-3 px-4 py-2 text-sm ${site ? "max-w-[1400px] justify-center" : ""}`}>
        <Megaphone size={16} className="hidden shrink-0 sm:block" />
        <p className={`min-w-0 ${site ? "text-center" : "flex-1"}`}>
          {current.title && <span className="font-bold">{current.title}</span>}
          {current.title && current.message && <span className="mx-1.5">·</span>}
          {current.message && <span>{current.message}</span>}
          {current.linkUrl && (
            <>
              {" "}
              {external ? (
                <a href={current.linkUrl} target="_blank" rel="noopener noreferrer" className={linkClass}>
                  {current.linkLabel || "Learn more"}
                </a>
              ) : (
                <Link href={current.linkUrl} className={linkClass}>
                  {current.linkLabel || "Learn more"}
                </Link>
              )}
            </>
          )}
        </p>
        {shown.length > 1 && (
          <span className="flex shrink-0 items-center gap-0.5 text-xs font-semibold">
            <button type="button" aria-label="Previous announcement" onClick={() => setIndex((i) => (i - 1 + shown.length) % shown.length)} className="rounded p-0.5 hover:bg-black/10">
              <ChevronLeft size={15} />
            </button>
            {Math.min(index, shown.length - 1) + 1}/{shown.length}
            <button type="button" aria-label="Next announcement" onClick={() => setIndex((i) => (i + 1) % shown.length)} className="rounded p-0.5 hover:bg-black/10">
              <ChevronRight size={15} />
            </button>
          </span>
        )}
        <button type="button" aria-label="Close announcement" onClick={close} className="shrink-0 rounded p-1 hover:bg-black/10">
          <X size={15} />
        </button>
      </div>
    </div>
  );
}
