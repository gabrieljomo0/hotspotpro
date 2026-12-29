"use client";

// Ratings and reviews of networking equipment. Anyone can read them; people with a HotspotPro account write them,
// and the super admin approves each one (Super admin → Device reviews).

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, BadgeCheck, ChevronDown, Package, Search, Star, Wifi } from "lucide-react";

import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { TowerLoading } from "@/components/TowerLoader";
import { dayText } from "@/lib/dates";
import { Stars } from "./Stars";
import { countText, loadReviews, WRITE_HREF, type MyReview, type RatedDevice, type ReviewsData } from "./reviews";

const field = "w-full rounded-lg border border-line-strong bg-surface px-4 text-sm text-ink outline-none focus:border-focus";
const STATE: Record<MyReview["status"], string> = { pending: "Waiting to be checked", approved: "Published", rejected: "Not published" };
const WORDS = ["", "Bad", "Poor", "Okay", "Good", "Very good"];

function DeviceRow({ d, open, onToggle }: { d: RatedDevice; open: boolean; onToggle: () => void }) {
  return (
    <article className="rounded-2xl border border-line bg-surface" data-testid="rated-device">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full items-center gap-4 p-4 text-left">
        <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-1">
          {/* eslint-disable-next-line @next/next/no-img-element -- the shop's own pictures */}
          {d.photoUrl ? <img src={d.photoUrl} alt="" loading="lazy" className="h-full w-full object-contain" /> : <Package size={26} className="text-faint" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block break-words font-bold">{d.device}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-2 text-sm"><Stars value={d.average} /> <b>{d.average}</b> <span className="text-muted">{countText(d.count)}</span></span>
        </span>
        <ChevronDown size={18} className={`shrink-0 text-muted transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul className="divide-y divide-line-soft border-t border-line-soft px-4">
          {d.reviews.map((r) => (
            <li key={r.id} className="py-4" data-testid="review">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <Stars value={r.stars} size={14} />
                <b className="break-words">{r.name}</b>
                {r.certified && <span className="inline-flex items-center gap-1 text-xs font-semibold"><BadgeCheck size={14} /> Certified installer</span>}
                <span className="text-xs text-muted">{dayText(r.at)}</span>
              </p>
              <p className="mt-1.5 whitespace-pre-line break-words text-sm leading-6 text-ink-2">{r.text}</p>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

export function ReviewsPage({ start }: { start: string }) {
  const [data, setData] = useState<ReviewsData | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(start);
  const [form, setForm] = useState({ device: "", stars: 0, text: "" });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const d = await loadReviews();
    if (d) setData(d); else setFailed(true);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- read once on open
  useEffect(() => { void load(); }, [load]);
  // The parts come after the page: go to the one asked for once it is there.
  const ready = !!data;
  useEffect(() => { if (ready && window.location.hash === "#write") document.getElementById("write")?.scrollIntoView(); }, [ready]);

  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setNote(null);
    const r = await fetch("/api/reviews", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(form) }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as { message?: string } | undefined;
    setBusy(false);
    if (!r?.ok) return setNote({ ok: false, text: d?.message ?? "Could not reach the server. Try again." });
    setForm({ device: "", stars: 0, text: "" });
    setNote({ ok: true, text: "Thank you. Our team reads it first, then it shows here." });
    await load();
  }
  async function remove(r: MyReview) {
    if (!(await askConfirm(`Delete your review of ${r.device}?`, "Delete"))) return;
    const done = await fetch(`/api/reviews?id=${encodeURIComponent(r.id)}`, { method: "DELETE" }).catch(() => null);
    setNote(done?.ok ? { ok: true, text: "Deleted." } : { ok: false, text: "Could not delete it. Try again." });
    await load();
  }

  const q = query.trim().toLowerCase();
  const devices = (data?.devices ?? []).filter((d) => !q || `${d.device} ${d.category}`.toLowerCase().includes(q));
  const me = data?.me;

  return (
    <main className="min-h-screen bg-soft text-ink">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-20 max-w-[1100px] items-center gap-4 px-5 lg:px-8">
          <Link href="/" className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-on-primary"><Wifi className="h-6 w-6" /></span>
            <span className="text-xl font-bold">HotspotPro</span>
          </Link>
          <Link href="/" className="ml-auto flex items-center gap-2 text-sm font-medium text-muted hover:underline"><ArrowLeft size={16} /> Home</Link>
        </div>
      </header>
      <div className="mx-auto max-w-[1100px] px-5 py-12 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-black tracking-tight md:text-4xl">Device ratings</h1>
            <p className="mt-2 text-muted">What installers say about the equipment they use.</p>
          </div>
          {data?.open && <a href="#write" className="rounded-lg bg-primary px-5 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover">Rate a device</a>}
        </div>
        {!data ? (failed ? <p className="py-16 text-center text-muted">Could not load the reviews. Reload the page to try again.</p> : <div className="py-16"><TowerLoading label="Loading" /></div>) : !data.open ? (
          <p className="py-16 text-center text-muted">Reviews are closed right now.</p>
        ) : (
          <>
            {data.devices.length === 0 ? <p className="mt-8 rounded-2xl border border-dashed border-line-strong p-8 text-center text-muted" data-testid="reviews-empty">No device is rated yet. Be the first.</p> : (
              <>
                <label className="mt-8 flex h-12 w-full max-w-md items-center gap-2 rounded-lg border border-line-strong bg-surface px-4">
                  <Search size={17} className="shrink-0 text-muted" />
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search a device" aria-label="Search a device" className="w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-faint" />
                </label>
                <div className="mt-5 grid items-start gap-4 md:grid-cols-2">
                  {devices.map((d) => <DeviceRow key={d.device} d={d} open={open === d.device} onToggle={() => setOpen((o) => (o === d.device ? "" : d.device))} />)}
                </div>
                {devices.length === 0 && <p className="mt-6 text-muted">Nothing matches.</p>}
              </>
            )}

            <section id="write" className="mt-12 scroll-mt-6 rounded-2xl border border-line bg-surface p-6">
              <h2 className="text-xl font-black">Rate a device</h2>
              {!me ? (
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <p className="mr-auto text-muted">Sign in with your HotspotPro account to write a review.</p>
                  <Link href={`/login?next=${encodeURIComponent(WRITE_HREF)}`} data-testid="review-sign-in" className="rounded-lg bg-primary px-5 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover">Sign in</Link>
                  <Link href={`/login?mode=register&next=${encodeURIComponent(WRITE_HREF)}`} className="rounded-lg border border-line-strong px-5 py-3 text-sm font-semibold hover:bg-soft">Create account</Link>
                </div>
              ) : (
                <form onSubmit={send} className="mt-4 grid gap-4" data-testid="review-form">
                  <div className="grid gap-4 md:grid-cols-2">
                    <label className="block text-sm font-semibold">
                      Device
                      <input list="review-devices" required maxLength={80} value={form.device} onChange={(e) => setForm((f) => ({ ...f, device: e.target.value }))} placeholder="Type or choose, e.g. hAP ax2" data-testid="review-device" className={`${field} mt-1.5 h-12 font-normal`} />
                      <datalist id="review-devices">{me.choices.map((c) => <option key={c} value={c} />)}</datalist>
                    </label>
                    <div className="text-sm font-semibold">
                      Your rating
                      <div className="mt-1.5 flex h-12 items-center gap-1" role="radiogroup" aria-label="Your rating">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button key={n} type="button" role="radio" aria-checked={form.stars === n} aria-label={`${n} star${n === 1 ? "" : "s"}`} data-testid={`review-star-${n}`} onClick={() => setForm((f) => ({ ...f, stars: n }))} className="p-1">
                            <Star size={28} className={n <= form.stars ? "fill-amber-400 text-amber-500" : "text-line-strong"} />
                          </button>
                        ))}
                        <span className="ml-2 text-sm font-normal text-muted">{WORDS[form.stars]}</span>
                      </div>
                    </div>
                  </div>
                  <label className="block text-sm font-semibold">
                    Why?
                    <textarea required minLength={10} maxLength={800} value={form.text} onChange={(e) => setForm((f) => ({ ...f, text: e.target.value }))} placeholder="What works well, and what problems did you meet?" data-testid="review-text" className={`${field} mt-1.5 h-28 py-3 font-normal`} />
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <button type="submit" disabled={busy} data-testid="review-send" className="h-12 rounded-lg bg-primary px-6 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-60">{busy ? "Please wait…" : "Post my review"}</button>
                    <span className="text-sm text-muted">Shown with your name: {me.name}</span>
                  </div>
                </form>
              )}
              {note && <p role="status" data-testid="review-note" className={`mt-3 text-sm font-semibold ${note.ok ? "" : "is-off"}`}>{note.text}</p>}
              {!!me?.reviews.length && (
                <div className="mt-6 border-t border-line-soft pt-4">
                  <h3 className="text-sm font-bold">Your reviews</h3>
                  <ul className="divide-y divide-line-soft">
                    {me.reviews.map((r) => (
                      <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 text-sm" data-testid="my-review">
                        <Stars value={r.stars} size={14} /> <b className="break-words">{r.device}</b> <span className="mr-auto text-muted">{STATE[r.status]}</span>
                        <button type="button" onClick={() => { setForm({ device: r.device, stars: r.stars, text: r.text }); document.getElementById("write")?.scrollIntoView(); }} className="font-semibold underline">Edit</button>
                        <button type="button" onClick={() => void remove(r)} className="font-semibold underline">Delete</button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
