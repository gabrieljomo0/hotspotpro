"use client";

// The learning dashboard: a learner's own area, separate from the hotspot business dashboards.
// My courses (with progress), courses to join (free at once, paid through Paystack), and the
// lesson player: video, notes and "mark as done".

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Circle, Clock, ExternalLink,
  GraduationCap, LogOut, MapPin, PlayCircle,
} from "lucide-react";

import { TowerLoading } from "@/components/TowerLoader";

type Lesson = { id: string; title: string; videoUrl?: string; notes?: string };
type Course = {
  id: string; title: string; summary: string; level: string; format?: string; duration?: string; price: number;
  startsAt?: string; imageUrl?: string; lessonCount: number; status: "pending" | "active" | null; done: string[];
  lessons: Lesson[]; link: { url: string; label: string } | null;
};
type Me = { learner: { id: string; name: string; email: string }; courses: Course[]; payOnline: boolean; currency: string };

const priceText = (n: number) => (n > 0 ? `GH₵ ${n.toLocaleString("en-GH")}` : "Free");
const dateText = (iso: string) => new Date(iso).toLocaleDateString("en-GH", { day: "numeric", month: "long", year: "numeric" });

/** A YouTube or Vimeo link as an embeddable player address; null for anything else. */
function embedUrl(raw?: string) {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const host = u.hostname.replace(/^www\.|^m\./, "");
    let id = "";
    if (host === "youtu.be") id = u.pathname.slice(1);
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      id = u.searchParams.get("v") || (u.pathname.match(/^\/(?:embed|shorts|live)\/([^/?]+)/)?.[1] ?? "");
    }
    if (id && /^[\w-]{6,20}$/.test(id)) return `https://www.youtube-nocookie.com/embed/${id}`;
    if (host === "vimeo.com") {
      const v = u.pathname.match(/^\/(\d+)/)?.[1];
      if (v) return `https://player.vimeo.com/video/${v}`;
    }
  } catch {
    /* not a link */
  }
  return null;
}

function Progress({ course }: { course: Course }) {
  const total = course.lessons.length;
  const pct = total ? Math.round((course.done.length / total) * 100) : 0;
  return (
    <div>
      <div className="h-2 overflow-hidden rounded-full bg-soft">
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-xs text-muted">{total ? `${course.done.length} of ${total} lessons done` : "Lessons coming soon"}</p>
    </div>
  );
}

export default function LearnDashboard() {
  const [me, setMe] = useState<Me | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [openCourse, setOpenCourse] = useState<string | null>(null);
  const [lessonIndex, setLessonIndex] = useState(0);
  const [highlight, setHighlight] = useState<string | null>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/learn/me", { cache: "no-store" });
    if (response.status === 401) {
      window.location.replace(`/learn/account?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
      return null;
    }
    const data = (await response.json()) as Me;
    setMe(data);
    return data;
  }, []);

  useEffect(() => {
    void (async () => {
      const params = new URLSearchParams(window.location.search);
      const reference = params.get("reference") || params.get("trxref");
      if (params.get("paystack") === "1" && reference) {
        const r = await fetch(`/api/learn/verify?reference=${encodeURIComponent(reference)}`, { cache: "no-store" });
        const d = (await r.json().catch(() => ({}))) as { message?: string };
        setNotice(r.ok ? { ok: true, text: "Payment received. Your course is open." } : { ok: false, text: d.message || "We could not confirm the payment yet." });
      }
      const data = await load();
      if (!data) return; // on the way to sign in: keep the address so it comes back here
      const wanted = params.get("enroll") || params.get("course");
      if (wanted) {
        const c = data.courses.find((x) => x.id === wanted);
        if (c?.status === "active") setOpenCourse(c.id);
        else if (c) setHighlight(c.id);
      }
      if (params.toString()) window.history.replaceState(null, "", "/learn/dashboard");
    })();
  }, [load]);

  async function enroll(course: Course) {
    setBusy(course.id);
    setNotice(null);
    try {
      const r = await fetch("/api/learn/enroll", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ courseId: course.id }) });
      const d = (await r.json().catch(() => ({}))) as { message?: string; url?: string; active?: boolean };
      if (!r.ok) return setNotice({ ok: false, text: d.message || "Could not enroll. Try again." });
      if (d.url) {
        window.location.assign(d.url); // Paystack checkout; it brings the learner back here
        return;
      }
      await load();
      setNotice({ ok: true, text: `You're on "${course.title}".` });
      setOpenCourse(course.id);
      setLessonIndex(0);
    } finally {
      setBusy(null);
    }
  }

  async function toggleDone(course: Course, lesson: Lesson) {
    const done = !course.done.includes(lesson.id);
    setMe((m) => m && { ...m, courses: m.courses.map((c) => (c.id === course.id ? { ...c, done: done ? [...c.done, lesson.id] : c.done.filter((x) => x !== lesson.id) } : c)) });
    const r = await fetch("/api/learn/progress", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ courseId: course.id, lessonId: lesson.id, done }) });
    if (!r.ok) await load();
  }

  async function signOut() {
    await fetch("/api/learn/logout", { method: "POST" }).catch(() => undefined);
    window.location.replace("/learn");
  }

  const mine = useMemo(() => me?.courses.filter((c) => c.status === "active") ?? [], [me]);
  const others = useMemo(() => me?.courses.filter((c) => c.status !== "active") ?? [], [me]);
  const current = openCourse ? mine.find((c) => c.id === openCourse) ?? null : null;

  if (!me) return <main className="min-h-screen bg-soft"><TowerLoading label="Opening your learning dashboard" className="py-40" /></main>;

  const firstName = me.learner.name.split(" ")[0];

  return (
    <main className="min-h-screen bg-soft text-ink">
      <header className="sticky top-0 z-40 border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-[1300px] items-center gap-3 px-5 lg:px-8">
          <button type="button" onClick={() => setOpenCourse(null)} className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-on-primary"><GraduationCap size={20} /></span>
            <span className="text-left">
              <span className="block font-bold leading-none">HotspotPro Learn</span>
              <span className="mt-1 block text-xs text-muted">My learning</span>
            </span>
          </button>
          <div className="ml-auto flex items-center gap-4">
            <Link href="/learn" className="hidden text-sm font-medium text-muted hover:underline sm:block">All courses</Link>
            <span className="hidden text-sm font-semibold sm:block">{me.learner.name}</span>
            <button type="button" onClick={signOut} className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm font-semibold hover:bg-soft">
              <LogOut size={15} /> Sign out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1300px] px-5 py-8 lg:px-8">
        {notice && (
          <p className={`mb-6 rounded-lg px-4 py-3 text-sm ${notice.ok ? "bg-tint text-ink" : "bg-red-50 text-red-700"}`}>{notice.text}</p>
        )}

        {current ? (
          <CourseView
            course={current}
            index={Math.min(lessonIndex, Math.max(0, current.lessons.length - 1))}
            onIndex={setLessonIndex}
            onBack={() => setOpenCourse(null)}
            onToggle={toggleDone}
          />
        ) : (
          <>
            <h1 className="text-3xl font-black">Welcome, {firstName}</h1>
            <p className="mt-1 text-muted">Your courses and lessons, all in one place.</p>

            <section className="mt-8">
              <h2 className="text-xl font-bold">My courses</h2>
              {mine.length === 0 ? (
                <p className="mt-3 rounded-lg border border-dashed border-line-strong bg-surface p-6 text-sm text-muted">
                  You&apos;re not on a course yet. Pick one below to start.
                </p>
              ) : (
                <div className="mt-4 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {mine.map((c) => (
                    <article key={c.id} className="flex flex-col rounded-lg border border-line bg-surface p-5" data-testid="my-course">
                      <p className="text-xs font-semibold text-muted">{c.level}</p>
                      <h3 className="mt-1 text-lg font-bold">{c.title}</h3>
                      <div className="mt-4 flex-1"><Progress course={c} /></div>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenCourse(c.id);
                          const next = c.lessons.findIndex((l) => !c.done.includes(l.id));
                          setLessonIndex(next < 0 ? 0 : next);
                        }}
                        className="mt-5 inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
                      >
                        <PlayCircle size={17} /> {c.done.length ? "Continue" : "Start"}
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {others.length > 0 && (
              <section className="mt-12">
                <h2 className="text-xl font-bold">More courses</h2>
                <div className="mt-4 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {others.map((c) => (
                    <article
                      key={c.id}
                      className={`flex flex-col overflow-hidden rounded-lg border bg-surface ${highlight === c.id ? "border-primary ring-2 ring-primary" : "border-line"}`}
                      data-testid="other-course"
                    >
                      {c.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- any web address the super admin pastes
                        <img src={c.imageUrl} alt="" className="h-36 w-full object-cover" loading="lazy" />
                      ) : (
                        <div className="flex h-36 items-center justify-center bg-primary text-on-primary"><GraduationCap className="h-12 w-12" /></div>
                      )}
                      <div className="flex flex-1 flex-col p-5">
                        <div className="flex flex-wrap gap-2 text-xs font-semibold">
                          <span className="rounded-full bg-soft px-2.5 py-1">{c.level}</span>
                          <span className="rounded-full bg-tint px-2.5 py-1">{priceText(c.price)}</span>
                        </div>
                        <h3 className="mt-3 text-lg font-bold">{c.title}</h3>
                        {c.summary && <p className="mt-2 line-clamp-3 text-sm text-muted">{c.summary}</p>}
                        <div className="mt-3 flex-1 space-y-1 text-sm text-ink-2">
                          {c.lessonCount > 0 && <p className="flex items-center gap-2"><PlayCircle size={15} className="text-muted" /> {c.lessonCount} lessons</p>}
                          {c.format && <p className="flex items-center gap-2"><MapPin size={15} className="text-muted" /> {c.format}</p>}
                          {c.duration && <p className="flex items-center gap-2"><Clock size={15} className="text-muted" /> {c.duration}</p>}
                          {c.startsAt && <p className="flex items-center gap-2"><CalendarDays size={15} className="text-muted" /> Starts {dateText(c.startsAt)}</p>}
                        </div>
                        {c.status === "pending" && <p className="mt-3 text-xs text-muted">Payment not finished yet.</p>}
                        <button
                          type="button"
                          disabled={busy === c.id || (c.price > 0 && !me.payOnline)}
                          onClick={() => enroll(c)}
                          className="mt-4 rounded-lg bg-primary px-4 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-60"
                          data-testid="enroll"
                        >
                          {busy === c.id ? "Please wait…" : c.price > 0 ? (c.status === "pending" ? `Finish paying ${priceText(c.price)}` : `Enroll · ${priceText(c.price)}`) : "Enroll free"}
                        </button>
                        {c.price > 0 && !me.payOnline && <p className="mt-2 text-xs text-muted">Online payment is not open yet. Contact support to join.</p>}
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}

function CourseView({ course, index, onIndex, onBack, onToggle }: {
  course: Course;
  index: number;
  onIndex: (i: number) => void;
  onBack: () => void;
  onToggle: (course: Course, lesson: Lesson) => void;
}) {
  const lesson = course.lessons[index];
  const embed = embedUrl(lesson?.videoUrl);
  const isDone = lesson ? course.done.includes(lesson.id) : false;

  return (
    <div>
      <button type="button" onClick={onBack} className="inline-flex items-center gap-2 text-sm font-medium text-muted hover:underline">
        <ArrowLeft size={16} /> My courses
      </button>
      <div className="mt-3 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-black md:text-3xl">{course.title}</h1>
          <div className="mt-2 w-64"><Progress course={course} /></div>
        </div>
        {course.link && (
          <a href={course.link.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-line-strong bg-surface px-4 py-2.5 text-sm font-semibold hover:bg-soft">
            {course.link.label} <ExternalLink size={15} />
          </a>
        )}
      </div>

      {course.lessons.length === 0 ? (
        <p className="mt-8 rounded-lg border border-dashed border-line-strong bg-surface p-8 text-center text-muted">
          The lessons for this course are being prepared. Check back soon.
        </p>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[300px_1fr]">
          <ol className="h-fit space-y-1 rounded-lg border border-line bg-surface p-2 lg:sticky lg:top-24">
            {course.lessons.map((l, i) => {
              const done = course.done.includes(l.id);
              return (
                <li key={l.id}>
                  <button
                    type="button"
                    onClick={() => onIndex(i)}
                    className={`flex w-full items-start gap-2 rounded-md px-3 py-2.5 text-left text-sm ${i === index ? "bg-tint font-semibold" : "hover:bg-soft"}`}
                  >
                    {done ? <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-ink" /> : <Circle size={17} className="mt-0.5 shrink-0 text-muted" />}
                    <span><span className="text-muted">{i + 1}.</span> {l.title}</span>
                  </button>
                </li>
              );
            })}
          </ol>

          {lesson && (
            <article className="rounded-lg border border-line bg-surface p-5 md:p-7" data-testid="lesson">
              <p className="text-xs font-bold uppercase tracking-widest text-muted">Lesson {index + 1} of {course.lessons.length}</p>
              <h2 className="mt-1 text-2xl font-black">{lesson.title}</h2>
              {embed ? (
                <div className="mt-5 aspect-video overflow-hidden rounded-lg bg-black">
                  <iframe
                    src={embed}
                    title={lesson.title}
                    className="h-full w-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              ) : lesson.videoUrl ? (
                <a href={lesson.videoUrl} target="_blank" rel="noopener noreferrer" className="mt-5 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-bold text-on-primary">
                  <PlayCircle size={17} /> Watch the video
                </a>
              ) : null}
              {lesson.notes && <div className="mt-5 whitespace-pre-line leading-7 text-ink-2">{lesson.notes}</div>}

              <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-line pt-5">
                <button
                  type="button"
                  onClick={() => onToggle(course, lesson)}
                  className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-bold ${isDone ? "border border-line-strong" : "bg-primary text-on-primary hover:bg-primary-hover"}`}
                  data-testid="mark-done"
                >
                  <CheckCircle2 size={17} /> {isDone ? "Done · mark as not done" : "Mark as done"}
                </button>
                <span className="ml-auto flex gap-2">
                  <button type="button" disabled={index === 0} onClick={() => onIndex(index - 1)} className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-2.5 text-sm font-semibold disabled:opacity-40">
                    <ChevronLeft size={16} /> Previous
                  </button>
                  <button type="button" disabled={index >= course.lessons.length - 1} onClick={() => onIndex(index + 1)} className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-2.5 text-sm font-semibold disabled:opacity-40">
                    Next <ChevronRight size={16} />
                  </button>
                </span>
              </div>
            </article>
          )}
        </div>
      )}
    </div>
  );
}
