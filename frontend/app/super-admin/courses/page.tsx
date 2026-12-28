"use client";

// Super admin → Courses. Two tabs: the courses, and the learners who signed up (Learners.tsx). Add the courses shown on the public Learn page (/learn): title, what it
// covers, level, format, length, price, start date, an enroll link and a picture. Hide, reorder,
// edit or delete them any time.

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, BookOpen, GraduationCap, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";

import { Badge, Card, Loading, PageInfo, api, dangerButton, inputClass, primaryButton, quietButton, scrollToTop, useApi, when } from "../ui";
import { Learners } from "./Learners";
import { LessonEditor, type Lesson } from "./LessonEditor";
import { currencyLabel, platformMoney, usePlatformCurrency } from "@/lib/platformMoney";
import { dayText } from "@/lib/dates";

type Course = {
  id: string; title: string; summary: string; level: string; format?: string; duration?: string; price: number;
  startsAt?: string; enrollUrl?: string; enrollLabel?: string; imageUrl?: string; published: boolean;
  lessons?: Lesson[]; language?: string; previewUrl?: string; platforms?: Platform[];
  createdAt: string; updatedAt: string; by: string;
};

type Platform = { name: string; url: string };
type Form = {
  id?: string; title: string; summary: string; level: string; format: string; duration: string; price: string;
  startsAt: string; enrollUrl: string; enrollLabel: string; imageUrl: string;
  language: string; previewUrl: string; platforms: Platform[];
};

const PLATFORMS = ["Skool", "YouTube", "TikTok", "Udemy", "Google Drive", "Telegram", "Facebook", "Other"];

const LEVELS = ["Beginner", "Intermediate", "Advanced", "All levels"];
const EMPTY: Form = {
  title: "", summary: "", level: "Beginner", format: "", duration: "", price: "0",
  startsAt: "", enrollUrl: "", enrollLabel: "", imageUrl: "",
  language: "English", previewUrl: "", platforms: [],
};

const dateOnly = (iso?: string) => (iso ? iso.slice(0, 10) : "");
const priceText = (n: number) => (n > 0 ? platformMoney(n, 0) : "Free");

export default function CoursesPage() {
  usePlatformCurrency(); // re-render once the platform currency is known
  const { data, error, reload } = useApi<{ courses: Course[] }>("/api/super/courses", 30000);
  const { data: people } = useApi<{ learners: { courses: { courseId: string; status: string }[] }[] }>("/api/super/learners", 60000);
  const [tab, setTab] = useState<"courses" | "learners">("courses");
  const [adding, setAdding] = useState(false);
  // /super-admin/learners opens here on the Learners tab.
  useEffect(() => { if (new URLSearchParams(window.location.search).get("tab") === "learners") queueMicrotask(() => setTab("learners")); }, []);
  const [form, setForm] = useState<Form>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [lessonsFor, setLessonsFor] = useState<string | null>(null);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));

  async function run(body: Record<string, unknown>, done: string) {
    setBusy(true);
    setMessage(null);
    try {
      await api("/api/super/courses", { method: "POST", body: JSON.stringify(body) });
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
        summary: form.summary,
        level: form.level,
        format: form.format,
        duration: form.duration,
        price: form.price,
        // Kept as the plain day, so it reads the same in every time zone.
        startsAt: form.startsAt ? `${form.startsAt}T12:00:00.000Z` : "",
        enrollUrl: form.enrollUrl,
        enrollLabel: form.enrollLabel,
        imageUrl: form.imageUrl,
        language: form.language,
        previewUrl: form.previewUrl,
        platforms: form.platforms,
      },
      form.id ? "Saved." : "Added. It's on the Learn page now.",
    );
    if (ok) { setForm(EMPTY); setAdding(false); }
  }

  function edit(c: Course) {
    setForm({
      id: c.id, title: c.title, summary: c.summary, level: c.level, format: c.format ?? "", duration: c.duration ?? "",
      price: String(c.price), startsAt: dateOnly(c.startsAt), enrollUrl: c.enrollUrl ?? "", enrollLabel: c.enrollLabel ?? "",
      imageUrl: c.imageUrl ?? "",
      language: c.language ?? "English", previewUrl: c.previewUrl ?? "", platforms: c.platforms ?? [],
    });
    setMessage(null);
    setAdding(true);
    scrollToTop();
  }

  const list = data?.courses ?? [];
  const enrolled = (id: string) => (people?.learners ?? []).filter((l) => l.courses.some((c) => c.courseId === id && c.status === "active")).length;
  function open(t: "courses" | "learners") { setTab(t); setAdding(false); setForm(EMPTY); setMessage(null); window.history.replaceState(null, "", t === "learners" ? "?tab=learners" : window.location.pathname); }

  return (
    <>
      <PageInfo>
        Courses appear on the public Learn page (/learn). People sign up there with a phone number or an email and a password: a learning account, separate from a hotspot business account, that never opens a business dashboard. Paid courses are paid with Mobile Money or a card, and open by themselves. Learners: everyone who signed up, the courses they are on and how far they are.
      </PageInfo>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(["courses", "learners"] as const).map((t) => (
          <button key={t} type="button" onClick={() => open(t)} aria-pressed={tab === t} data-testid={`courses-tab-${t}`}
            className={`rounded-full border px-4 py-2 text-sm font-semibold ${tab === t ? "border-primary bg-tint ring-1 ring-primary" : "border-line bg-surface"}`}>
            {t === "courses" ? `Courses${data ? ` · ${list.length}` : ""}` : `Learners${people ? ` · ${people.learners.length}` : ""}`}
          </button>
        ))}
        <Link href="/learn" target="_blank" className="text-sm font-semibold underline">Open the Learn page</Link>
        {tab === "courses" && !adding && <button type="button" onClick={() => { setForm(EMPTY); setMessage(null); setAdding(true); }} className={`${primaryButton} ml-auto inline-flex items-center gap-1.5`} data-testid="course-new"><Plus size={16} /> New course</button>}
      </div>
      {tab === "learners" ? <Learners /> : (
    <div className="space-y-6">
      {message && !adding && <p className={`rounded-lg px-4 py-3 text-sm ${message.ok ? "bg-tint text-ink" : "bg-red-50 text-red-700"}`} data-testid="course-message">{message.text}</p>}
      {adding && <Card title={form.id ? "Edit course" : "New course"}>
        <div className="grid gap-4 lg:grid-cols-2">
          <label className="block text-sm font-semibold text-ink lg:col-span-2">
            Course title
            <input className={`${inputClass} mt-1`} maxLength={120} value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. MikroTik hotspot setup for beginners" data-testid="course-title" />
          </label>
          <label className="block text-sm font-semibold text-ink lg:col-span-2">
            What it covers
            <textarea className={`${inputClass} mt-1 h-24 py-2`} maxLength={1000} value={form.summary} onChange={(e) => set("summary", e.target.value)} placeholder="A few sentences: what people will learn and who it's for" />
          </label>
          <label className="block text-sm font-semibold text-ink">
            Language
            <select className={`${inputClass} mt-1`} value={form.language} onChange={(e) => set("language", e.target.value)} data-testid="course-language">
              <option>English</option>
              <option>Twi</option>
            </select>
          </label>
          <label className="block text-sm font-semibold text-ink">
            Snippet video <span className="font-normal text-muted">(optional, anyone can watch it)</span>
            <input className={`${inputClass} mt-1`} value={form.previewUrl} onChange={(e) => set("previewUrl", e.target.value)} placeholder="YouTube, TikTok or Vimeo link" data-testid="course-preview" />
          </label>
          <label className="block text-sm font-semibold text-ink">
            Level
            <select className={`${inputClass} mt-1`} value={form.level} onChange={(e) => set("level", e.target.value)}>
              {LEVELS.map((l) => <option key={l}>{l}</option>)}
            </select>
          </label>
          <label className="block text-sm font-semibold text-ink">
            Price in {currencyLabel()} <span className="font-normal text-muted">(0 for free)</span>
            <input type="number" min={0} className={`${inputClass} mt-1`} value={form.price} onChange={(e) => set("price", e.target.value)} />
          </label>
          <label className="block text-sm font-semibold text-ink">
            Format <span className="font-normal text-muted">(optional)</span>
            <input className={`${inputClass} mt-1`} maxLength={60} value={form.format} onChange={(e) => set("format", e.target.value)} placeholder="Online, In person · Accra, Videos…" />
          </label>
          <label className="block text-sm font-semibold text-ink">
            Length <span className="font-normal text-muted">(optional)</span>
            <input className={`${inputClass} mt-1`} maxLength={40} value={form.duration} onChange={(e) => set("duration", e.target.value)} placeholder="2 days, 4 weeks…" />
          </label>
          <label className="block text-sm font-semibold text-ink">
            Starts on <span className="font-normal text-muted">(optional)</span>
            <input type="date" className={`${inputClass} mt-1`} value={form.startsAt} onChange={(e) => set("startsAt", e.target.value)} />
          </label>
          <label className="block text-sm font-semibold text-ink">
            Picture link <span className="font-normal text-muted">(optional)</span>
            <input className={`${inputClass} mt-1`} value={form.imageUrl} onChange={(e) => set("imageUrl", e.target.value)} placeholder="https://…/picture.jpg" />
          </label>
          <label className="block text-sm font-semibold text-ink">
            Link for learners on the course <span className="font-normal text-muted">(optional)</span>
            <input className={`${inputClass} mt-1`} value={form.enrollUrl} onChange={(e) => set("enrollUrl", e.target.value)} placeholder="WhatsApp group, live class (Zoom/Meet)…" />
          </label>
          <label className="block text-sm font-semibold text-ink">
            Link button text <span className="font-normal text-muted">(optional)</span>
            <input className={`${inputClass} mt-1`} maxLength={40} value={form.enrollLabel} onChange={(e) => set("enrollLabel", e.target.value)} placeholder="Join the WhatsApp group" />
          </label>
        </div>
        <fieldset className="mt-5">
          <legend className="text-sm font-semibold text-ink">Full course on other sites <span className="font-normal text-muted">(optional, shown only after paying)</span></legend>
          <div className="mt-2 space-y-2">
            {form.platforms.map((p, i) => (
              <div key={i} className="flex flex-wrap gap-2">
                <select
                  className={`${inputClass} w-40`}
                  value={PLATFORMS.includes(p.name) ? p.name : "Other"}
                  onChange={(e) => set("platforms", form.platforms.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                >
                  {PLATFORMS.map((name) => <option key={name}>{name}</option>)}
                </select>
                <input
                  className={`${inputClass} min-w-[240px] flex-1`}
                  placeholder="https://www.skool.com/… or a YouTube playlist"
                  value={p.url}
                  onChange={(e) => set("platforms", form.platforms.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))}
                />
                <button type="button" className={quietButton} aria-label="Remove link" onClick={() => confirmThen("Remove this link? It is gone once you save.", "Remove", () => set("platforms", form.platforms.filter((_, j) => j !== i)))}>
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
            {form.platforms.length < 10 && (
              <button type="button" className={quietButton} onClick={() => set("platforms", [...form.platforms, { name: "Skool", url: "" }])} data-testid="add-platform">
                + Add a site (Skool, YouTube, TikTok…)
              </button>
            )}
          </div>
        </fieldset>
        <p className="mt-3 text-xs text-muted">
          The snippet and any lessons you tick as &quot;Free preview&quot; can be watched by anyone. Everything else, the link above and the full-course sites
          open only after paying. Add lessons after saving, with the Lessons button.
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button type="button" className={primaryButton} disabled={busy} onClick={save} data-testid="course-save">
            {form.id ? "Save changes" : "Add course"}
          </button>
          <button type="button" className={quietButton} disabled={busy} onClick={() => { setForm(EMPTY); setAdding(false); setMessage(null); }}>Cancel</button>
          {message && <p className={`text-sm ${message.ok ? "text-ink" : "text-red-600"}`}>{message.text}</p>}
        </div>
      </Card>}

      <Card title="Your courses" subtitle="In the order shown on the Learn page. Use the arrows to reorder.">
        {!data ? (
          <Loading error={error} />
        ) : list.length === 0 ? (
          <p className="text-sm text-muted">No courses yet. The Learn page says courses are coming soon until you press New course and add one.</p>
        ) : (
          <ul className="divide-y divide-line">
            {list.map((c, index) => (
              <li key={c.id} className="py-4" data-testid="course-row">
                <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div className="flex min-w-0 gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-tint text-ink">
                    <GraduationCap size={20} />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {c.published ? <Badge tone="green">On Learn page</Badge> : <Badge tone="grey">Hidden</Badge>}
                      <Badge tone="blue">{c.language ?? "English"}</Badge>
                      <Badge tone="blue">{c.level}</Badge>
                      <Badge tone="amber">{priceText(c.price)}</Badge>
                    </div>
                    <p className="mt-2 font-semibold text-ink">{c.title}</p>
                    {c.summary && <p className="mt-0.5 line-clamp-2 text-sm text-ink-2">{c.summary}</p>}
                    <p className="mt-1 text-xs text-muted">
                      {[c.format, c.duration, c.startsAt ? `starts ${dayText(c.startsAt)}` : ""].filter(Boolean).join(" · ") || `Added ${when(c.createdAt)}`}
                    </p>
                    <p className="mt-1 text-xs text-muted">{(c.lessons ?? []).length} lesson{(c.lessons ?? []).length === 1 ? "" : "s"} · {enrolled(c.id)} learner{enrolled(c.id) === 1 ? "" : "s"}</p>
                    {c.enrollUrl && <p className="mt-1 truncate text-xs text-link">{c.enrollLabel || "Open link"} → {c.enrollUrl}</p>}
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <button type="button" className={quietButton} onClick={() => setLessonsFor(lessonsFor === c.id ? null : c.id)} data-testid="course-lessons">
                    <BookOpen size={15} /> Lessons
                  </button>
                  <button type="button" className={quietButton} disabled={busy || index === 0} aria-label="Move up" onClick={() => run({ action: "move", id: c.id, direction: "up" }, "Moved.")}>
                    <ArrowUp size={15} />
                  </button>
                  <button type="button" className={quietButton} disabled={busy || index === list.length - 1} aria-label="Move down" onClick={() => run({ action: "move", id: c.id, direction: "down" }, "Moved.")}>
                    <ArrowDown size={15} />
                  </button>
                  <button
                    type="button"
                    className={quietButton}
                    disabled={busy}
                    onClick={() => run({ action: "toggle", id: c.id, published: !c.published }, c.published ? "Hidden from the Learn page." : "Back on the Learn page.")}
                  >
                    {c.published ? "Hide" : "Show"}
                  </button>
                  <button type="button" className={quietButton} disabled={busy} onClick={() => edit(c)} aria-label="Edit">
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    className={dangerButton}
                    disabled={busy}
                    aria-label="Delete"
                    onClick={() => {
                      confirmThen(`Delete "${c.title}"? This can't be undone.`, "Delete", () => void run({ action: "delete", id: c.id }, "Deleted."));
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
                </div>
                {lessonsFor === c.id && (
                  <LessonEditor courseId={c.id} initial={c.lessons ?? []} onSaved={reload} onClose={() => setLessonsFor(null)} />
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
      )}
    </>
  );
}
