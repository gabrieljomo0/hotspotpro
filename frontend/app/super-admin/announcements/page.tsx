"use client";

// Super admin → Announcements. Post a notice or advert ("what's coming up") for people visiting
// the website, for everyone signed in to a business dashboard, or both. Stop, edit or delete it any time.

import { useState } from "react";
import { Globe2, LayoutDashboard, Megaphone, Pencil, Trash2 } from "lucide-react";

import { Badge, Card, Loading, api, dangerButton, inputClass, primaryButton, quietButton, useApi, when } from "../ui";

type Announcement = {
  id: string; title: string; message: string; linkUrl?: string; linkLabel?: string;
  onSite: boolean; onDashboards: boolean; active: boolean; startsAt?: string; endsAt?: string;
  createdAt: string; updatedAt: string; by: string; live: boolean;
};

type Form = {
  id?: string; title: string; message: string; linkUrl: string; linkLabel: string;
  onSite: boolean; onDashboards: boolean; startsAt: string; endsAt: string;
};

const EMPTY: Form = { title: "", message: "", linkUrl: "", linkLabel: "", onSite: true, onDashboards: true, startsAt: "", endsAt: "" };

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

  async function save() {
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
        startsAt: fromLocal(form.startsAt),
        endsAt: fromLocal(form.endsAt),
        active: true,
      },
      form.id ? "Saved. Everyone sees the new version." : "Posted. It shows the next time a page opens.",
    );
    if (ok) setForm(EMPTY);
  }

  function edit(a: Announcement) {
    setForm({
      id: a.id, title: a.title, message: a.message, linkUrl: a.linkUrl ?? "", linkLabel: a.linkLabel ?? "",
      onSite: a.onSite, onDashboards: a.onDashboards, startsAt: toLocal(a.startsAt), endsAt: toLocal(a.endsAt),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const list = data?.announcements ?? [];

  return (
    <div className="space-y-6">
      <Card
        title={form.id ? "Edit announcement" : "New announcement"}
        subtitle="Tell people what's coming up: new features, offers, training, or planned maintenance."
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
          <label className="block text-sm font-semibold text-ink">
            Start showing <span className="font-normal text-muted">(optional, otherwise now)</span>
            <input type="datetime-local" className={`${inputClass} mt-1`} value={form.startsAt} onChange={(e) => set("startsAt", e.target.value)} />
          </label>
          <label className="block text-sm font-semibold text-ink">
            Stop showing <span className="font-normal text-muted">(optional, otherwise until you stop it)</span>
            <input type="datetime-local" className={`${inputClass} mt-1`} value={form.endsAt} onChange={(e) => set("endsAt", e.target.value)} />
          </label>
        </div>

        <fieldset className="mt-5">
          <legend className="text-sm font-semibold text-ink">Who sees it</legend>
          <div className="mt-2 flex flex-wrap gap-3">
            <label className={`flex cursor-pointer items-center gap-2 rounded-lg border px-4 py-2.5 text-sm ${form.onSite ? "border-focus bg-tint" : "border-line"}`}>
              <input type="checkbox" checked={form.onSite} onChange={(e) => set("onSite", e.target.checked)} data-testid="ann-site" />
              <Globe2 size={16} /> Everyone visiting the website
            </label>
            <label className={`flex cursor-pointer items-center gap-2 rounded-lg border px-4 py-2.5 text-sm ${form.onDashboards ? "border-focus bg-tint" : "border-line"}`}>
              <input type="checkbox" checked={form.onDashboards} onChange={(e) => set("onDashboards", e.target.checked)} data-testid="ann-dashboards" />
              <LayoutDashboard size={16} /> Every business dashboard
            </label>
          </div>
        </fieldset>

        {(form.title || form.message) && (
          <div className="mt-5">
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted">Preview</p>
            <div className="flex items-center gap-3 rounded-lg bg-primary px-4 py-2.5 text-sm text-on-primary">
              <Megaphone size={16} className="shrink-0" />
              <p>
                {form.title && <span className="font-bold">{form.title}</span>}
                {form.title && form.message && <span className="mx-1.5">·</span>}
                {form.message}
                {form.linkUrl && <span className="ml-1.5 font-bold underline">{form.linkLabel || "Learn more"}</span>}
              </p>
            </div>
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
                    {a.onSite && <Badge tone="blue">Website</Badge>}
                    {a.onDashboards && <Badge tone="blue">Dashboards</Badge>}
                  </div>
                  <p className="mt-2 font-semibold text-ink">{a.title || a.message}</p>
                  {a.title && a.message && <p className="mt-0.5 text-sm text-ink-2">{a.message}</p>}
                  {a.linkUrl && <p className="mt-1 truncate text-xs text-link">{a.linkLabel || "Learn more"} → {a.linkUrl}</p>}
                  <p className="mt-1 text-xs text-muted">
                    Posted {when(a.createdAt)}
                    {a.endsAt ? ` · until ${when(a.endsAt)}` : ""}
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
