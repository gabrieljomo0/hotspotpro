"use client";

// Super admin → Announcements. Send a notice, alert or advert to the website only, the website and
// every business dashboard, or business dashboards only. Pick when it starts, how long it lasts,
// what kind it is (colour) and how it shows: a strip at the top, a pop-up, or a card in the corner.
// Stop, edit or delete it any time.

import { useRef, useState } from "react";
import { Globe2, ImagePlus, LayoutDashboard, Pencil, Trash2 } from "lucide-react";

import { AnnouncementCard } from "@/components/AnnouncementBar";
import { DISPLAY_OPTIONS, KIND_OPTIONS, kindStyle, type AnnouncementDisplay, type AnnouncementKind } from "@/components/announcements/announcementStyle";
import { compressImage } from "@/components/portal/compressImage";
import { Badge, Card, Loading, api, dangerButton, inputClass, primaryButton, quietButton, useApi, when } from "../ui";

type Announcement = {
  id: string; title: string; message: string; linkUrl?: string; linkLabel?: string;
  onSite: boolean; onDashboards: boolean; active: boolean; startsAt?: string; endsAt?: string;
  kind?: AnnouncementKind; display?: AnnouncementDisplay; dismissible?: boolean; imageUrl?: string;
  createdAt: string; updatedAt: string; by: string; live: boolean;
};

type Audience = "site" | "both" | "dashboards";
type Form = {
  id?: string; title: string; message: string; linkUrl: string; linkLabel: string;
  audience: Audience; startNow: boolean; startsAt: string; duration: string; endsAt: string;
  kind: AnnouncementKind; display: AnnouncementDisplay; dismissible: boolean; imageUrl: string;
};

const EMPTY: Form = {
  title: "", message: "", linkUrl: "", linkLabel: "", audience: "both", startNow: true, startsAt: "", duration: "1d", endsAt: "",
  kind: "info", display: "strip", dismissible: true, imageUrl: "",
};

const AUDIENCES: { value: Audience; label: string; icon: typeof Globe2 }[] = [
  { value: "site", label: "Landing page only", icon: Globe2 },
  { value: "both", label: "Landing page and business dashboards", icon: Globe2 },
  { value: "dashboards", label: "Business dashboards only", icon: LayoutDashboard },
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
  const { data, error, reload } = useApi<{ announcements: Announcement[] }>("/api/super/announcements", 30000);
  const [form, setForm] = useState<Form>(EMPTY);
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
        onSite: form.audience !== "dashboards",
        onDashboards: form.audience !== "site",
        startsAt: t.startsAt,
        endsAt: t.endsAt,
        kind: form.kind,
        display: form.display,
        dismissible: form.dismissible,
        imageUrl: form.imageUrl,
        active: true,
      },
      form.id ? "Saved. Everyone sees the new version." : "Published. It shows the next time a page opens.",
    );
    if (ok) setForm(EMPTY);
  }

  function edit(a: Announcement) {
    setForm({
      id: a.id, title: a.title, message: a.message, linkUrl: a.linkUrl ?? "", linkLabel: a.linkLabel ?? "",
      audience: a.onSite && a.onDashboards ? "both" : a.onSite ? "site" : "dashboards",
      startNow: !a.startsAt, startsAt: toLocal(a.startsAt),
      duration: a.endsAt ? "custom" : "until", endsAt: toLocal(a.endsAt),
      kind: a.kind ?? "info", display: a.display ?? "strip", dismissible: a.dismissible !== false, imageUrl: a.imageUrl ?? "",
    });
    setMessage(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function pickImage(file?: File) {
    if (!file) return;
    const data = await compressImage(file, 900, 0.75);
    if (!data) return setMessage({ ok: false, text: "That file is not a picture." });
    set("imageUrl", data);
  }

  const list = data?.announcements ?? [];

  return (
    <div className="space-y-6">
      <Card
        title={form.id ? "Edit announcement" : "New announcement"}
        subtitle="Send a notice, alert or advert to the landing page, business dashboards, or both. Choose when it starts, how long it lasts and how it shows."
      >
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
          <legend className="text-sm font-semibold text-ink">Who sees it</legend>
          <div className="mt-2 flex flex-wrap gap-3">
            {AUDIENCES.map((o) => (
              <label key={o.value} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-4 py-2.5 text-sm ${form.audience === o.value ? "border-focus bg-tint font-semibold" : "border-line"}`}>
                <input type="radio" name="ann-audience" checked={form.audience === o.value} onChange={() => set("audience", o.value)} data-testid={`ann-audience-${o.value}`} />
                <o.icon size={16} /> {o.label}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="mt-6">
          <legend className="text-sm font-semibold text-ink">What kind</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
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

        <div className="mt-6">
          <p className="text-sm font-semibold text-ink">Picture <span className="font-normal text-muted">(optional, shows on pop-ups and corner cards, good for adverts)</span></p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            {form.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- an uploaded data URL or a saved picture address
              <img src={form.imageUrl} alt="" className="h-16 w-28 rounded-lg border border-line object-cover" />
            )}
            <button type="button" className={quietButton} onClick={() => imageInput.current?.click()} data-testid="ann-image-button">
              <ImagePlus size={15} /> {form.imageUrl ? "Change picture" : "Upload picture"}
            </button>
            {form.imageUrl && (
              <button type="button" className={quietButton} onClick={() => set("imageUrl", "")}>Remove picture</button>
            )}
            <input ref={imageInput} type="file" accept="image/*" className="hidden" onChange={(e) => { void pickImage(e.target.files?.[0]); e.target.value = ""; }} data-testid="ann-image-input" />
          </div>
        </div>

        {(form.title || form.message) && (
          <div className="mt-6" data-testid="ann-preview">
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted">Preview</p>
            {form.display === "strip" ? (
              (() => {
                const st = kindStyle(form.kind, form.audience === "dashboards");
                const Icon = st.icon;
                return (
                  <div className={`flex items-center gap-3 rounded-lg px-4 py-2.5 text-sm ${st.box}`}>
                    <Icon size={16} className="shrink-0" />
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
                  a={{ id: "preview", title: form.title, message: form.message, linkUrl: form.linkUrl || undefined, linkLabel: form.linkLabel, updatedAt: "", kind: form.kind, display: form.display, dismissible: form.dismissible, imageUrl: form.imageUrl || undefined }}
                  onClose={() => undefined}
                />
              </div>
            )}
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button type="button" className={primaryButton} disabled={busy} onClick={save} data-testid="ann-save">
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
                    <Badge tone="grey">{KIND_OPTIONS.find((k) => k.value === (a.kind ?? "info"))?.label}</Badge>
                    <Badge tone="grey">{DISPLAY_OPTIONS.find((d) => d.value === (a.display ?? "strip"))?.label}</Badge>
                    {a.dismissible === false && <Badge tone="amber">Can&apos;t be closed</Badge>}
                  </div>
                  <p className="mt-2 font-semibold text-ink">{a.title || a.message}</p>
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
                      if (window.confirm("Delete this announcement? This can't be undone.")) void run({ action: "delete", id: a.id }, "Deleted.");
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
