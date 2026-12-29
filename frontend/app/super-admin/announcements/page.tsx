"use client";

// Super admin → Announcements. Send a notice, alert or advert to the landing page, business
// dashboards and/or the captive portals (customers' WiFi login pages), to every business or only
// to the ones picked. Pick when it starts, how long it lasts,
// what kind it is (colour) and how it shows: a strip at the top, a pop-up, or a card in the corner.
// Stop, edit or delete it any time.

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { useEffect, useRef, useState } from "react";
import { Film, Globe2, ImagePlus, LayoutDashboard, Pencil, Search, Trash2, Wifi } from "lucide-react";

import { AnnouncementCard, FallingEffect } from "@/components/AnnouncementBar";
import { DISPLAY_OPTIONS, EFFECT_OPTIONS, GREETINGS, KIND_OPTIONS, STICKERS, kindStyle, type AnnouncementDisplay, type AnnouncementEffect, type AnnouncementKind } from "@/components/announcements/announcementStyle";
import { compressImage } from "@/components/portal/compressImage";
import { HolidayCalendar } from "./HolidayCalendar";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { Badge, Card, Loading, api, dangerButton, inputClass, primaryButton, quietButton, scrollToTop, useApi, when } from "../ui";

type Announcement = {
  id: string; title: string; message: string; linkUrl?: string; linkLabel?: string;
  onSite: boolean; onDashboards: boolean; onPortals?: boolean; tenantIds?: string[]; active: boolean; startsAt?: string; endsAt?: string;
  kind?: AnnouncementKind; display?: AnnouncementDisplay; dismissible?: boolean; imageUrl?: string;
  sticker?: string; effect?: AnnouncementEffect; video?: string;
  createdAt: string; updatedAt: string; by: string; live: boolean;
};

type Form = {
  id?: string; title: string; message: string; linkUrl: string; linkLabel: string;
  onSite: boolean; onDashboards: boolean; onPortals: boolean;
  /** "all": every business. "some": only `tenantIds`. */
  target: "all" | "some"; tenantIds: string[]; startNow: boolean; startsAt: string; duration: string; endsAt: string;
  kind: AnnouncementKind; display: AnnouncementDisplay; dismissible: boolean; imageUrl: string;
  sticker: string; effect: AnnouncementEffect | ""; /** Where the uploaded video is kept, and an address to show it here. */ video: string; videoUrl: string;
};

const EMPTY: Form = {
  title: "", message: "", linkUrl: "", linkLabel: "", onSite: true, onDashboards: true, onPortals: false, target: "all", tenantIds: [], startNow: true, startsAt: "", duration: "1d", endsAt: "",
  kind: "info", display: "strip", dismissible: true, imageUrl: "", sticker: "", effect: "", video: "", videoUrl: "",
};

/** How long the video runs, or null when this browser can't play it (then most phones can't either). */
function videoSeconds(url: string): Promise<number | null> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    const timer = window.setTimeout(() => resolve(null), 10_000);
    const done = (n: number | null) => { window.clearTimeout(timer); resolve(n); };
    v.preload = "metadata";
    v.onloadedmetadata = () => done(v.videoWidth > 0 ? v.duration : null);
    v.onerror = () => done(null);
    v.src = url;
  });
}

const AUDIENCES: { key: "onSite" | "onDashboards" | "onPortals"; label: string; hint: string; icon: typeof Globe2 }[] = [
  { key: "onSite", label: "Landing page", hint: "Everyone visiting the website", icon: Globe2 },
  { key: "onDashboards", label: "Business and agent dashboards", hint: "Owners and staff; agents see the greetings only", icon: LayoutDashboard },
  { key: "onPortals", label: "Captive portals", hint: "Customers on the WiFi login page", icon: Wifi },
];

/** How long it lasts: minutes, or "until" (until stopped) / "custom" (pick an end). */
const DURATIONS: { value: string; label: string; minutes?: number }[] = [
  { value: "1h", label: "1 hour", minutes: 60 },
  { value: "6h", label: "6 hours", minutes: 360 },
  { value: "1d", label: "1 day", minutes: 1440 },
  { value: "3d", label: "3 days", minutes: 4320 },
  { value: "1w", label: "1 week", minutes: 10080 },
  { value: "2w", label: "2 weeks", minutes: 20160 },
  { value: "1m", label: "1 month", minutes: 43200 },
  { value: "until", label: "Until I stop it" },
  { value: "custom", label: "Pick an end date" },
];

/** ISO → the value a datetime-local box wants (local time). */
function toLocal(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : "");

function status(a: Announcement) {
  if (a.live) return <Badge tone="green">Showing now</Badge>;
  if (!a.active) return <Badge tone="grey">Stopped</Badge>;
  if (a.startsAt && Date.parse(a.startsAt) > Date.now()) return <Badge tone="blue">Starts {when(a.startsAt)}</Badge>;
  return <Badge tone="amber">Ended</Badge>;
}

export default function AnnouncementsPage() {
  const { data, error, reload } = useApi<{ announcements: Announcement[]; adsAccepted?: string[] }>("/api/super/announcements", 30000);
  const { data: tenantsData } = useApi<{ tenants: { id: string; name: string; tag: string }[] }>("/api/super/tenants");
  const [pickQuery, setPickQuery] = useState("");

  const [form, setForm] = useState<Form>(EMPTY);
  // Opened from a business's page ("Send a notice"): that business is already picked, dashboard only.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("business");
    if (!id) return;
    const t = setTimeout(() => setForm((f) => ({ ...f, onSite: false, onDashboards: true, target: "some", tenantIds: [id] })), 0);
    return () => clearTimeout(t);
  }, []);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));
  const imageInput = useRef<HTMLInputElement>(null);

  async function run(body: Record<string, unknown>, done: string) {
    setBusy(true);
    setMessage(null);
    try {
      await api("/api/super/announcements", { method: "POST", body: JSON.stringify(body) });
      setMessage({ ok: true, text: done });
      await reload();
      return true;
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  }

  function timing(): { startsAt: string; endsAt: string } | string {
    const start = form.startNow ? "" : fromLocal(form.startsAt);
    if (!form.startNow && !start) return "Pick when it should start, or choose Now.";
    if (form.duration === "until") return { startsAt: start, endsAt: "" };
    if (form.duration === "custom") {
      const end = fromLocal(form.endsAt);
      if (!end) return "Pick when it should stop.";
      return { startsAt: start, endsAt: end };
    }
    const minutes = DURATIONS.find((d) => d.value === form.duration)?.minutes ?? 1440;
    const from = start ? Date.parse(start) : Date.now();
    return { startsAt: start, endsAt: new Date(from + minutes * 60_000).toISOString() };
  }

  async function save() {
    if (form.target === "some" && !form.tenantIds.length) {
      setMessage({ ok: false, text: "Pick at least one business, or choose Every business." });
      return;
    }
    const t = timing();
    if (typeof t === "string") {
      setMessage({ ok: false, text: t });
      return;
    }
    const ok = await run(
      {
        action: form.id ? "update" : "create",
        id: form.id,
        title: form.title,
        message: form.message,
        linkUrl: form.linkUrl,
        linkLabel: form.linkLabel,
        onSite: form.onSite,
        onDashboards: form.onDashboards,
        onPortals: form.onPortals,
        tenantIds: form.target === "some" ? form.tenantIds : [],
        startsAt: t.startsAt,
        endsAt: t.endsAt,
        kind: form.kind,
        display: form.display,
        dismissible: form.dismissible,
        imageUrl: form.imageUrl,
        sticker: form.sticker,
        effect: form.effect,
        video: form.video,
        // Editing leaves a stopped one stopped.
        ...(form.id ? {} : { active: true }),
      },
      form.id ? "Saved." : "Published. It shows the next time a page opens.",
    );
    if (ok) setForm(EMPTY);
  }

  function edit(a: Announcement) {
    setForm({
      id: a.id, title: a.title, message: a.message, linkUrl: a.linkUrl ?? "", linkLabel: a.linkLabel ?? "",
      onSite: a.onSite, onDashboards: a.onDashboards, onPortals: a.onPortals === true,
      target: a.tenantIds?.length ? "some" : "all", tenantIds: a.tenantIds ?? [],
      startNow: !a.startsAt, startsAt: toLocal(a.startsAt),
      duration: a.endsAt ? "custom" : "until", endsAt: toLocal(a.endsAt),
      kind: a.kind ?? "info", display: a.display ?? "strip", dismissible: a.dismissible !== false, imageUrl: a.imageUrl ?? "",
      sticker: a.sticker ?? "", effect: a.effect ?? "", video: a.video ?? "",
      videoUrl: a.video ? `/api/site-video?announcement=${encodeURIComponent(a.id)}&v=${encodeURIComponent(a.updatedAt)}` : "",
    });
    setMessage(null);
    scrollToTop();
  }

  async function pickImage(file?: File) {
    if (!file) return;
    const data = await compressImage(file, 900, 0.75);
    if (!data) return setMessage({ ok: false, text: "That file is not a picture." });
    // A strip has no room for a picture.
    setForm((f) => ({ ...f, imageUrl: data, display: f.display === "strip" ? "popup" : f.display }));
  }

  const videoInput = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState<number | null>(null);
  async function pickVideo(file?: File) {
    if (!file) return;
    setMessage(null);
    if (file.size > 20 * 1024 * 1024) return setMessage({ ok: false, text: "The video is bigger than 20 MB. Use a shorter one." });
    const local = URL.createObjectURL(file);
    const refuse = (text: string) => { URL.revokeObjectURL(local); setMessage({ ok: false, text }); };
    setSending(0);
    try {
      const seconds = await videoSeconds(local);
      if (seconds === null) return refuse("This video can't be played in a browser. Save it as MP4 and try again.");
      if (seconds > 61) return refuse("Keep the video to one minute or less.");
      const signed = await api<{ path: string; uploadUrl: string }>("/api/super/announcements/video", { method: "POST", body: JSON.stringify({ type: file.type, size: file.size }) });
      await new Promise<void>((resolve, reject) => {
        const x = new XMLHttpRequest();
        x.open("PUT", signed.uploadUrl);
        x.setRequestHeader("content-type", file.type);
        x.upload.onprogress = (e) => { if (e.lengthComputable) setSending(Math.round((e.loaded / e.total) * 100)); };
        x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error("The video did not go through. Try again.")));
        x.onerror = () => reject(new Error("The video did not go through. Check your connection and try again."));
        x.send(file);
      });
      setForm((f) => ({ ...f, video: signed.path, videoUrl: local, display: f.display === "strip" ? "popup" : f.display }));
    } catch (e) {
      refuse((e as Error).message);
    } finally {
      setSending(null);
    }
  }

  /** A ready-made greeting: fills in the form as a pop-up everywhere; nothing is posted yet. */
  function greet(g: (typeof GREETINGS)[number]) {
    setForm((f) => ({
      ...f, title: g.title, message: g.message, sticker: g.sticker, effect: g.effect, kind: "greeting",
      onSite: true, onPortals: true, onDashboards: true, display: "popup", target: "all", tenantIds: [], duration: "3d", startNow: true,
    }));
    setMessage(null);
  }

  const list = data?.announcements ?? [];

  return (
    <div className="space-y-6">
      <HolidayCalendar />
      <Card
        title={form.id ? "Edit announcement" : "New announcement"}
        subtitle="A greeting, notice or advert for the landing page, business dashboards or captive portals."
      >
        <div className="mb-5 flex flex-wrap items-center gap-2" data-testid="ann-greetings">
          <span className="mr-1 flex items-center gap-1 text-sm font-semibold text-ink">Wish everyone<InfoTip label="About wishing everyone">Fills in the form: a pop-up on the landing page, every login page, and the business and agent dashboards. Change what you like, then press Publish.</InfoTip></span>
          {GREETINGS.map((g) => (
            <button key={g.name} type="button" className={`${quietButton} inline-flex items-center gap-1.5`} onClick={() => greet(g)}>
              <span className="text-base leading-none">{g.sticker}</span> {g.name}
            </button>
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <label className="block text-sm font-semibold text-ink">
            Title
            <input className={`${inputClass} mt-1`} maxLength={120} value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Coming soon: SMS bundles" data-testid="ann-title" />
          </label>
          <label className="block text-sm font-semibold text-ink">
            Message
            <input className={`${inputClass} mt-1`} maxLength={600} value={form.message} onChange={(e) => set("message", e.target.value)} placeholder="One or two short sentences" data-testid="ann-message" />
          </label>
          <label className="block text-sm font-semibold text-ink">
            Button link <span className="font-normal text-muted">(optional)</span>
            <input className={`${inputClass} mt-1`} value={form.linkUrl} onChange={(e) => set("linkUrl", e.target.value)} placeholder="https://… or /login?mode=register" />
          </label>
          <label className="block text-sm font-semibold text-ink">
            Button text <span className="font-normal text-muted">(optional)</span>
            <input className={`${inputClass} mt-1`} maxLength={40} value={form.linkLabel} onChange={(e) => set("linkLabel", e.target.value)} placeholder="Learn more" />
          </label>
        </div>

        <fieldset className="mt-6">
          <legend className="text-sm font-semibold text-ink">Where it shows</legend>
          <div className="mt-2 grid gap-2 md:grid-cols-3">
            {AUDIENCES.map((o) => (
              <label key={o.key} className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm ${form[o.key] ? "border-focus bg-tint" : "border-line"}`}>
                <input type="checkbox" className="mt-1" checked={form[o.key]} onChange={(e) => set(o.key, e.target.checked)} data-testid={`ann-${o.key}`} />
                <span>
                  <span className="flex items-center gap-2 font-semibold text-ink"><o.icon size={15} /> {o.label}</span>
                  <span className="text-xs text-muted">{o.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {form.kind === "advert" && form.onPortals && (
          <p className="mt-4 rounded-lg bg-soft p-3 text-sm text-ink-2" data-testid="ann-ads-accepted">
            On captive portals an advert shows only where the owner accepted HotspotPro adverts: {data?.adsAccepted?.length ? data.adsAccepted.join(", ") : "nobody yet"}.
          </p>
        )}

        {(form.onDashboards || form.onPortals) && (
          <fieldset className="mt-6">
            <legend className="text-sm font-semibold text-ink">Which businesses</legend>
            <div className="mt-2 flex flex-wrap gap-3">
              <label className={`flex cursor-pointer items-center gap-2 rounded-lg border px-4 py-2.5 text-sm ${form.target === "all" ? "border-focus bg-tint font-semibold" : "border-line"}`}>
                <input type="radio" name="ann-target" checked={form.target === "all"} onChange={() => set("target", "all")} data-testid="ann-target-all" /> Every business
              </label>
              <label className={`flex cursor-pointer items-center gap-2 rounded-lg border px-4 py-2.5 text-sm ${form.target === "some" ? "border-focus bg-tint font-semibold" : "border-line"}`}>
                <input
                  type="radio"
                  name="ann-target"
                  checked={form.target === "some"}
                  onChange={() => setForm((f) => ({ ...f, target: "some", onSite: false }))}
                  data-testid="ann-target-some"
                />
                Only the ones I pick {form.tenantIds.length > 0 && <span className="text-muted">({form.tenantIds.length})</span>}
              </label>
            </div>
            {form.target === "some" && (
              <div className="mt-3 rounded-lg border border-line p-3" data-testid="ann-business-picker">
                <p className="mb-2 text-xs text-muted">The landing page is for everyone, so it is switched off for a message to chosen businesses.</p>
                <div className="relative mb-2">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
                  <input value={pickQuery} onChange={(e) => setPickQuery(e.target.value)} placeholder="Search businesses" className={`${inputClass} pl-8`} data-testid="ann-business-search" />
                </div>
                <div className="max-h-56 overflow-y-auto">
                  {(tenantsData?.tenants ?? [])
                    .filter((t) => !pickQuery.trim() || `${t.name} ${t.tag}`.toLowerCase().includes(pickQuery.trim().toLowerCase()))
                    .map((t) => (
                      <label key={t.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-soft">
                        <input
                          type="checkbox"
                          checked={form.tenantIds.includes(t.id)}
                          onChange={(e) => set("tenantIds", e.target.checked ? [...form.tenantIds, t.id] : form.tenantIds.filter((x) => x !== t.id))}
                          data-testid="ann-business-option"
                        />
                        <span className="font-semibold text-ink">{t.name}</span>
                        <span className="text-xs text-faint">{t.tag}</span>
                      </label>
                    ))}
                  {!tenantsData && <p className="px-2 py-1.5 text-sm text-muted">Loading businesses…</p>}
                </div>
              </div>
            )}
          </fieldset>
        )}

        <fieldset className="mt-6">
          <legend className="text-sm font-semibold text-ink">What kind</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {KIND_OPTIONS.map((o) => {
              const st = kindStyle(o.value);
              return (
                <label key={o.value} className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm ${form.kind === o.value ? "border-focus bg-tint" : "border-line"}`}>
                  <input type="radio" name="ann-kind" className="mt-1" checked={form.kind === o.value} onChange={() => set("kind", o.value)} data-testid={`ann-kind-${o.value}`} />
                  <span>
                    <span className="flex items-center gap-2 font-semibold text-ink">
                      <span className={`inline-block h-3 w-3 rounded-full ${st.accent}`} /> {o.label}
                    </span>
                    <span className="text-xs text-muted">{o.hint}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="mt-6">
          <legend className="text-sm font-semibold text-ink">How it shows</legend>
          <div className="mt-2 grid gap-2 md:grid-cols-3">
            {DISPLAY_OPTIONS.map((o) => (
              <label key={o.value} className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm ${form.display === o.value ? "border-focus bg-tint" : "border-line"}`}>
                <input type="radio" name="ann-display" className="mt-1" checked={form.display === o.value} onChange={() => set("display", o.value)} data-testid={`ann-display-${o.value}`} />
                <span>
                  <span className="font-semibold text-ink">{o.label}</span>
                  <span className="block text-xs text-muted">{o.hint}</span>
                </span>
              </label>
            ))}
          </div>
          <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={form.dismissible} onChange={(e) => set("dismissible", e.target.checked)} data-testid="ann-dismissible" />
            People can close it
            <span className="text-xs text-muted">(off: it stays until it ends; a pop-up comes back each time a page opens)</span>
          </label>
        </fieldset>

        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <fieldset>
            <legend className="text-sm font-semibold text-ink">When it starts</legend>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm"><input type="radio" name="ann-start" checked={form.startNow} onChange={() => set("startNow", true)} data-testid="ann-start-now" /> Now</label>
              <label className="flex items-center gap-2 text-sm"><input type="radio" name="ann-start" checked={!form.startNow} onChange={() => set("startNow", false)} data-testid="ann-start-later" /> Later</label>
              {!form.startNow && (
                <input type="datetime-local" className={`${inputClass} max-w-[240px]`} value={form.startsAt} onChange={(e) => set("startsAt", e.target.value)} data-testid="ann-starts-at" />
              )}
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-sm font-semibold text-ink">How long it lasts</legend>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <select className={`${inputClass} max-w-[220px]`} value={form.duration} onChange={(e) => set("duration", e.target.value)} data-testid="ann-duration">
                {DURATIONS.map((d) => (
                  <option key={d.value} value={d.value}>{d.label}</option>
                ))}
              </select>
              {form.duration === "custom" && (
                <input type="datetime-local" className={`${inputClass} max-w-[240px]`} value={form.endsAt} onChange={(e) => set("endsAt", e.target.value)} data-testid="ann-ends-at" />
              )}
            </div>
          </fieldset>
        </div>

        <fieldset className="mt-6">
          <legend className="text-sm font-semibold text-ink">Sticker <span className="font-normal text-muted">(optional)</span></legend>
          <div className="mt-2 flex flex-wrap items-center gap-1.5" data-testid="ann-stickers">
            {STICKERS.map((s) => (
              <button
                key={s}
                type="button"
                aria-label={`Sticker ${s}`}
                aria-pressed={form.sticker === s}
                onClick={() => set("sticker", form.sticker === s ? "" : s)}
                className={`flex h-10 w-10 items-center justify-center rounded-lg border text-xl ${form.sticker === s ? "border-focus bg-tint" : "border-line hover:bg-soft"}`}
              >
                {s}
              </button>
            ))}
            <select aria-label="Falling effect" className={`${inputClass} max-w-[190px]`} value={form.effect} onChange={(e) => set("effect", e.target.value as Form["effect"])} data-testid="ann-effect">
              {EFFECT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
        </fieldset>

        <div className="mt-6">
          <p className="text-sm font-semibold text-ink">Picture, flyer or short video <span className="font-normal text-muted">(optional, shows on pop-ups and corner cards; a video can be up to 1 minute and 20 MB)</span></p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            {form.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- an uploaded data URL or a saved picture address
              <img src={form.imageUrl} alt="" className="h-16 w-28 rounded-lg border border-line object-cover" />
            )}
            <button type="button" className={`${quietButton} inline-flex items-center gap-1.5`} onClick={() => imageInput.current?.click()} data-testid="ann-image-button">
              <ImagePlus size={15} /> {form.imageUrl ? "Change picture" : "Upload picture"}
            </button>
            {form.imageUrl && (
              <button type="button" className={dangerButton} onClick={() => confirmThen("Remove the picture?", "Remove", () => set("imageUrl", ""))}>Remove picture</button>
            )}
            <input ref={imageInput} type="file" accept="image/*" className="hidden" onChange={(e) => { void pickImage(e.target.files?.[0]); e.target.value = ""; }} data-testid="ann-image-input" />
            <button type="button" className={`${quietButton} inline-flex items-center gap-1.5`} disabled={sending !== null} onClick={() => videoInput.current?.click()} data-testid="ann-video-button">
              <Film size={15} /> {sending !== null ? `Sending… ${sending}%` : form.video ? "Change video" : "Upload video"}
            </button>
            {form.video && sending === null && (
              <button type="button" className={dangerButton} onClick={() => confirmThen("Remove the video?", "Remove", () => setForm((f) => ({ ...f, video: "", videoUrl: "" })))}>Remove video</button>
            )}
            <input ref={videoInput} type="file" accept="video/mp4,video/quicktime,video/webm" className="hidden" onChange={(e) => { void pickVideo(e.target.files?.[0]); e.target.value = ""; }} data-testid="ann-video-input" />
          </div>
        </div>

        {(form.title || form.message || form.sticker || form.imageUrl || form.video) && (
          <div className="mt-6" data-testid="ann-preview">
            {form.effect && <FallingEffect key={form.effect} effect={form.effect} />}
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted">Preview</p>
            {form.display === "strip" ? (
              (() => {
                const st = kindStyle(form.kind, !form.onSite);
                const Icon = st.icon;
                return (
                  <div className={`flex items-center gap-3 rounded-lg px-4 py-2.5 text-sm ${st.box}`}>
                    {form.sticker ? <span className="shrink-0 text-xl leading-none">{form.sticker}</span> : <Icon size={16} className="shrink-0" />}
                    <p>
                      {form.title && <span className="font-bold">{form.title}</span>}
                      {form.title && form.message && <span className="mx-1.5">·</span>}
                      {form.message}
                      {form.linkUrl && <span className="ml-1.5 font-bold underline">{form.linkLabel || "Learn more"}</span>}
                    </p>
                  </div>
                );
              })()
            ) : (
              <div className={`flex rounded-lg bg-soft p-4 ${form.display === "popup" ? "justify-center" : "justify-end"}`}>
                <AnnouncementCard
                  popup={form.display === "popup"}
                  a={{ id: "preview", title: form.title, message: form.message, linkUrl: form.linkUrl || undefined, linkLabel: form.linkLabel, updatedAt: "", kind: form.kind, display: form.display, dismissible: form.dismissible, imageUrl: form.imageUrl || undefined, sticker: form.sticker || undefined, videoUrl: form.videoUrl || undefined }}
                  onClose={() => undefined}
                />
              </div>
            )}
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button type="button" className={primaryButton} disabled={busy || sending !== null} onClick={save} data-testid="ann-save">
            {form.id ? "Save changes" : "Publish"}
          </button>
          {form.id && (
            <button type="button" className={quietButton} disabled={busy} onClick={() => setForm(EMPTY)}>
              Cancel editing
            </button>
          )}
          {message && <p className={`text-sm ${message.ok ? "text-ink" : "text-red-600"}`}>{message.text}</p>}
        </div>
      </Card>

      <Card title="Your announcements" subtitle="Newest first. Up to five that are showing at once rotate in the strip.">
        {!data ? (
          <Loading error={error} />
        ) : list.length === 0 ? (
          <p className="text-sm text-muted">Nothing posted yet. The strip stays hidden until you publish one.</p>
        ) : (
          <ul className="divide-y divide-line">
            {list.map((a) => (
              <li key={a.id} className="flex flex-col gap-3 py-4 md:flex-row md:items-start md:justify-between" data-testid="ann-row">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {status(a)}
                    {a.onSite && <Badge tone="blue">Landing page</Badge>}
                    {a.onDashboards && <Badge tone="blue">Dashboards</Badge>}
                    {a.onPortals && <Badge tone="blue">Captive portals</Badge>}
                    {a.tenantIds?.length ? (
                      <Badge tone="grey">
                        {a.tenantIds.length === 1
                          ? (tenantsData?.tenants.find((t) => t.id === a.tenantIds?.[0])?.name ?? "1 business")
                          : `${a.tenantIds.length} businesses`}
                      </Badge>
                    ) : null}
                    <Badge tone="grey">{KIND_OPTIONS.find((k) => k.value === (a.kind ?? "info"))?.label}</Badge>
                    <Badge tone="grey">{DISPLAY_OPTIONS.find((d) => d.value === (a.display ?? "strip"))?.label}</Badge>
                    {a.dismissible === false && <Badge tone="amber">Can&apos;t be closed</Badge>}
                  </div>
                  <p className="mt-2 font-semibold text-ink">{a.sticker ? `${a.sticker} ` : ""}{a.title || a.message || (a.video ? "Video" : a.imageUrl ? "Picture" : "Sticker")}</p>
                  {a.title && a.message && <p className="mt-0.5 text-sm text-ink-2">{a.message}</p>}
                  {a.linkUrl && <p className="mt-1 truncate text-xs text-link">{a.linkLabel || "Learn more"} → {a.linkUrl}</p>}
                  <p className="mt-1 text-xs text-muted">
                    Posted {when(a.createdAt)}
                    {a.startsAt ? ` · from ${when(a.startsAt)}` : ""}
                    {a.endsAt ? ` · until ${when(a.endsAt)}` : " · until you stop it"}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <button
                    type="button"
                    className={quietButton}
                    disabled={busy}
                    onClick={() => run({ action: "toggle", id: a.id, active: !a.active }, a.active ? "Stopped." : "Switched on.")}
                  >
                    {a.active ? "Stop" : "Show again"}
                  </button>
                  <button type="button" className={quietButton} disabled={busy} onClick={() => edit(a)} aria-label="Edit">
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    className={dangerButton}
                    disabled={busy}
                    aria-label="Delete"
                    onClick={() => {
                      confirmThen("Delete this announcement? This can't be undone.", "Delete", () => void run({ action: "delete", id: a.id }, "Deleted."));
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
