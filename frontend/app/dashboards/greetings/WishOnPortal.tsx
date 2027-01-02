"use client";

// The wish on the business's own login page: everyone who opens the login page of any of its routers sees it as a
// banner at the top, until its last day.

import { useState } from "react";
import { AnnouncementCard } from "@/components/AnnouncementBar";
import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { dayText } from "@/lib/dates";

export type PortalWish = { on: boolean; title: string; message: string; sticker: string; effect?: string; until: string; updatedAt: string };
type Day = { title: string; message: string; sticker: string; effect?: string; until: string };

const STICKERS = ["🎉", "🎄", "🎆", "🌙", "🐣", "❤️", "💐", "🎁", "🙏", "📣"];
const field = "mt-1 h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm font-normal text-ink outline-none focus:border-focus";
const local = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export function WishOnPortal({ saved, day, premium, onSave }: { saved: PortalWish | null; day?: Day; premium: boolean; onSave: (body: Record<string, unknown>) => Promise<boolean> }) {
  const [today] = useState(() => local(Date.now()));
  const live = !!saved?.on && saved.until >= today;
  // What is showing now can be changed; else the chosen celebration is filled in.
  const [w, setW] = useState(() => {
    const from = live ? saved! : day;
    return { title: from?.title ?? "", message: from?.message ?? "", sticker: from?.sticker ?? "🎉", effect: from?.effect ?? "", until: from?.until ?? local(Date.now() + 3 * 86400000) };
  });
  const [busy, setBusy] = useState(false);
  const save = async (on: boolean) => { setBusy(true); await onSave({ on, ...w }); setBusy(false); };

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface" data-testid="portal-wish">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
          On your login page
          <InfoTip>Everyone who opens the login page of any of your routers sees this wish as a banner at the top, and can close it. It costs no SMS.</InfoTip>
        </h3>
        <span className={`text-xs font-semibold ${live && premium ? "is-on" : "text-muted"}`} data-testid="portal-wish-state">{live && premium ? `Showing until ${dayText(saved!.until)}` : "Not showing"}</span>
      </div>
      <div className="grid gap-5 p-4 md:grid-cols-[1fr_auto]">
        <div className="space-y-3">
          <label className="block text-sm font-semibold text-ink">Title<input value={w.title} maxLength={80} onChange={(e) => setW({ ...w, title: e.target.value })} data-testid="portal-wish-title" className={field} /></label>
          <label className="block text-sm font-semibold text-ink">Words<input value={w.message} maxLength={300} onChange={(e) => setW({ ...w, message: e.target.value })} data-testid="portal-wish-message" className={field} /></label>
          <div className="flex flex-wrap items-end gap-3">
            <label className="block text-sm font-semibold text-ink">Last day<input type="date" value={w.until} min={today} onChange={(e) => setW({ ...w, until: e.target.value })} data-testid="portal-wish-until" className={field} /></label>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Sticker">
              {[...new Set([w.sticker, ...STICKERS])].filter(Boolean).map((s) => (
                <button key={s} type="button" aria-label={`Sticker ${s}`} aria-pressed={w.sticker === s} onClick={() => setW({ ...w, sticker: s })} className={`grid h-10 w-10 place-items-center rounded-lg border text-xl ${w.sticker === s ? "border-focus bg-tint" : "border-line hover:bg-soft"}`}>{s}</button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="button" disabled={busy || !premium || !(w.title.trim() || w.message.trim()) || !w.until} onClick={() => void save(true)} data-testid="portal-wish-show" className="h-10 rounded-lg bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-40">{live ? "Save changes" : "Show it"}</button>
            {live && <button type="button" disabled={busy} onClick={() => confirmThen("Take the wish off your login page?", "Take it off", () => save(false))} data-testid="portal-wish-stop" className="h-10 rounded-lg border border-line px-4 text-sm font-semibold text-red-600 hover:bg-soft">Take it off</button>}
          </div>
        </div>
        <div className="flex items-center justify-center rounded-xl bg-soft p-4 md:w-80">
          <AnnouncementCard a={{ id: "wish", title: w.title, message: w.message, sticker: w.sticker, updatedAt: "", kind: "greeting", display: "popup" }} />
        </div>
      </div>
    </section>
  );
}
