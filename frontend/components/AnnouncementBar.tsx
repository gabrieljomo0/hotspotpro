"use client";

// The super admin's announcements (Super admin → Announcements), shown the way each one was set:
//  - strip:  a bar across the top of the page; several at once rotate with arrows.
//  - popup:  a box in the middle of the screen over the page.
//  - corner: a small card at the bottom right.
// "site": the public website. "dashboards": inside every business dashboard. "portal": the customers'
// WiFi login page (its notices come with the portal settings, passed in as `items`).
// Closing one hides it in this browser until it is edited. One the super admin made "can't be closed"
// has no close button (a pop-up can still be put away, but comes back on the next page open).

import Link from "next/link";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { kindStyle, type AnnouncementDisplay, type AnnouncementKind } from "@/components/announcements/announcementStyle";

export type LiveAnnouncement = {
  id: string; title: string; message: string; linkUrl?: string; linkLabel?: string; updatedAt: string;
  kind?: AnnouncementKind; display?: AnnouncementDisplay; dismissible?: boolean; imageUrl?: string;
};

const HIDDEN_KEY = "hotspotpro:hidden-announcements";
const hiddenKey = (a: LiveAnnouncement) => `${a.id}@${a.updatedAt}`;

function readHidden(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

function ActionLink({ a, className }: { a: LiveAnnouncement; className: string }) {
  if (!a.linkUrl) return null;
  const label = a.linkLabel || "Learn more";
  return a.linkUrl.startsWith("/") ? (
    <Link href={a.linkUrl} className={className}>
      {label}
    </Link>
  ) : (
    <a href={a.linkUrl} target="_blank" rel="noopener noreferrer" className={className}>
      {label}
    </a>
  );
}

/** The pop-up and corner card body (also used for the preview on the super admin page). */
export function AnnouncementCard({ a, onClose, popup }: { a: LiveAnnouncement; onClose?: () => void; popup?: boolean }) {
  const style = kindStyle(a.kind);
  const Icon = style.icon;
  return (
    <div className={`relative overflow-hidden rounded-2xl border border-line bg-surface text-ink shadow-2xl ${popup ? "w-full max-w-md" : "w-full max-w-sm"}`}>
      {a.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- an uploaded picture or a web address the super admin set
        <img src={a.imageUrl} alt="" className={`w-full object-cover ${popup ? "max-h-40 sm:max-h-56" : "hidden max-h-36 sm:block"}`} />
      )}
      <div className={`flex items-center gap-2 px-4 py-2 text-xs font-bold uppercase tracking-wider ${style.accent}`}>
        <Icon size={14} /> {a.kind === "advert" ? "Offer" : a.kind === "alert" ? "Alert" : a.kind === "maintenance" ? "Maintenance" : "Announcement"}
      </div>
      <div className={popup ? "p-5" : "p-4"}>
        {a.title && <p className={`${popup ? "text-xl" : "text-base"} font-black`}>{a.title}</p>}
        {a.message && <p className="mt-1 text-sm leading-6 text-ink-2">{a.message}</p>}
        {(a.linkUrl || (popup && onClose)) && (
          <div className="mt-4 flex flex-wrap gap-2">
            <ActionLink a={a} className="inline-flex items-center rounded-lg bg-primary px-4 py-2 text-sm font-bold text-on-primary hover:bg-primary-hover" />
            {popup && onClose && (
              <button type="button" onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-soft">
                {a.dismissible === false ? "Not now" : "Close"}
              </button>
            )}
          </div>
        )}
      </div>
      {onClose && (popup || a.dismissible !== false) && (
        <button type="button" aria-label="Close announcement" onClick={onClose} className="absolute right-2 top-2 rounded-full bg-black/40 p-1 text-white hover:bg-black/60">
          <X size={14} />
        </button>
      )}
    </div>
  );
}

export function AnnouncementBar({ audience, items }: { audience: "site" | "dashboards" | "portal"; items?: LiveAnnouncement[] }) {
  const [all, setAll] = useState<LiveAnnouncement[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  // Pop-ups put away for this page view only (ones that can't be closed for good).
  const [putAway, setPutAway] = useState<string[]>([]);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (audience !== "portal") return;
    const t = setTimeout(() => {
      setHidden(readHidden());
      setAll(Array.isArray(items) ? items : []);
    }, 0);
    return () => clearTimeout(t);
  }, [audience, items]);

  useEffect(() => {
    if (audience === "portal") return;
    let cancelled = false;
    fetch(`/api/announcements?for=${audience}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { announcements: [] }))
      .then((body: { announcements?: LiveAnnouncement[] }) => {
        if (cancelled) return;
        setHidden(readHidden());
        setAll(Array.isArray(body.announcements) ? body.announcements : []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [audience]);

  const visible = useMemo(
    () => all.filter((a) => !putAway.includes(a.id) && (a.dismissible === false || !hidden.includes(hiddenKey(a)))),
    [all, hidden, putAway],
  );
  const strips = visible.filter((a) => (a.display ?? "strip") === "strip");
  const popup = visible.find((a) => a.display === "popup");
  const corners = visible.filter((a) => a.display === "corner").slice(0, 2);

  function close(a: LiveAnnouncement) {
    if (a.dismissible === false) {
      setPutAway((l) => [...l, a.id]);
      return;
    }
    const next = [...readHidden().slice(-40), hiddenKey(a)];
    localStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
    setHidden(next);
    setIndex(0);
  }

  const onDashboard = audience === "dashboards";
  const current = strips.length ? strips[Math.min(index, strips.length - 1)] : null;
  const style = current ? kindStyle(current.kind, onDashboard) : null;
  const Icon = style?.icon;

  return (
    <>
      {current && style && Icon && (
        <div role="region" aria-label="Announcement" data-testid={`announcement-${audience}`} data-kind={current.kind ?? "info"} className={style.box}>
          <div className={`mx-auto flex items-center gap-3 px-4 py-2 text-sm ${onDashboard ? "" : "max-w-[1400px] justify-center"}`}>
            <Icon size={16} className="hidden shrink-0 sm:block" />
            <p className={`min-w-0 ${onDashboard ? "flex-1" : "text-center"}`}>
              {current.title && <span className="font-bold">{current.title}</span>}
              {current.title && current.message && <span className="mx-1.5">·</span>}
              {current.message && <span>{current.message}</span>}
              {current.linkUrl && (
                <>
                  {" "}
                  <ActionLink a={current} className="shrink-0 font-bold underline underline-offset-2" />
                </>
              )}
            </p>
            {strips.length > 1 && (
              <span className="flex shrink-0 items-center gap-0.5 text-xs font-semibold">
                <button type="button" aria-label="Previous announcement" onClick={() => setIndex((i) => (i - 1 + strips.length) % strips.length)} className="rounded p-0.5 hover:bg-black/10">
                  <ChevronLeft size={15} />
                </button>
                {Math.min(index, strips.length - 1) + 1}/{strips.length}
                <button type="button" aria-label="Next announcement" onClick={() => setIndex((i) => (i + 1) % strips.length)} className="rounded p-0.5 hover:bg-black/10">
                  <ChevronRight size={15} />
                </button>
              </span>
            )}
            {current.dismissible !== false && (
              <button type="button" aria-label="Close announcement" onClick={() => close(current)} className="shrink-0 rounded p-1 hover:bg-black/10">
                <X size={15} />
              </button>
            )}
          </div>
        </div>
      )}

      {popup && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Announcement" data-testid={`announcement-popup-${audience}`}>
          <AnnouncementCard a={popup} popup onClose={() => close(popup)} />
        </div>
      )}

      {corners.length > 0 && (
        <div className="fixed bottom-20 right-4 z-[80] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-3 sm:bottom-6" data-testid={`announcement-corner-${audience}`}>
          {corners.map((a) => (
            <AnnouncementCard key={a.id} a={a} onClose={() => close(a)} />
          ))}
        </div>
      )}
    </>
  );
}
