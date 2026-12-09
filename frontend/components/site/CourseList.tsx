"use client";

// The courses on the public SchoolGhana page (/learn). The super admin adds them under
// Super admin → Courses. Anyone can switch between English and Twi courses, watch a course's
// snippet and its free preview lessons; Enroll opens the learner's own dashboard (sign up first).

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Clock, GraduationCap, Languages, Lock, MapPin, PlayCircle, X } from "lucide-react";

import { TowerLoading } from "@/components/TowerLoader";
import { VideoPlayer } from "@/components/site/VideoPlayer";
import { supportHref } from "@/lib/siteContact";

type PreviewLesson = { id: string; title: string; videoUrl?: string; notes?: string };
type Course = {
  id: string; title: string; summary: string; level: string; format?: string; duration?: string; price: number;
  startsAt?: string; imageUrl?: string; lessonCount: number; language: string; previewUrl?: string; previewLessons: PreviewLesson[];
};

export const LANGUAGE_TABS = ["All", "English", "Twi"] as const;
const priceText = (n: number) => (n > 0 ? `GH₵ ${n.toLocaleString("en-GH")}` : "Free");
const dateText = (iso: string) => new Date(iso).toLocaleDateString("en-GH", { day: "numeric", month: "long", year: "numeric" });

export function LanguageTabs({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="inline-flex rounded-lg border border-line bg-surface p-1" role="tablist" aria-label="Course language">
      {LANGUAGE_TABS.map((tab) => (
        <button
          key={tab}
          type="button"
          role="tab"
          aria-selected={value === tab}
          onClick={() => onChange(tab)}
          className={`rounded-md px-4 py-2 text-sm font-semibold transition ${value === tab ? "bg-primary text-on-primary" : "text-muted hover:text-ink"}`}
        >
          {tab === "All" ? "All courses" : tab}
        </button>
      ))}
    </div>
  );
}

function PreviewModal({ course, onClose }: { course: Course; onClose: () => void }) {
  const items = [
    ...(course.previewUrl ? [{ id: "snippet", title: "Course snippet", videoUrl: course.previewUrl } as PreviewLesson] : []),
    ...course.previewLessons,
  ];
  const [index, setIndex] = useState(0);
  const item = items[index];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4" onClick={onClose}>
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-lg bg-surface p-5 md:p-7" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Preview: ${course.title}`}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-muted">Free preview · {course.language}</p>
            <h3 className="mt-1 text-2xl font-black">{course.title}</h3>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 hover:bg-soft" aria-label="Close preview"><X size={20} /></button>
        </div>

        {items.length > 1 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {items.map((it, i) => (
              <button
                key={it.id}
                type="button"
                onClick={() => setIndex(i)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold ${i === index ? "bg-primary text-on-primary" : "bg-soft hover:bg-tint"}`}
              >
                {it.title}
              </button>
            ))}
          </div>
        )}

        {item && (
          <div className="mt-5">
            <VideoPlayer url={item.videoUrl} title={item.title} />
            {item.notes && <p className="mt-4 whitespace-pre-line leading-7 text-ink-2">{item.notes}</p>}
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-line pt-5">
          <p className="text-sm text-muted">
            <Lock size={14} className="mr-1 inline" />
            {course.lessonCount > 0 ? `The full course has ${course.lessonCount} lessons.` : "Get the full course."}
          </p>
          <Link
            href={`/learn/dashboard?enroll=${encodeURIComponent(course.id)}`}
            className="ml-auto rounded-lg bg-primary px-5 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
          >
            {course.price > 0 ? `Get full access · ${priceText(course.price)}` : "Enroll free"}
          </Link>
        </div>
      </div>
    </div>
  );
}

export function CourseList() {
  const [courses, setCourses] = useState<Course[] | null>(null);
  const [language, setLanguage] = useState<string>("All");
  const [preview, setPreview] = useState<Course | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/courses", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { courses: [] }))
      .then((d: { courses?: Course[] }) => { if (!cancelled) setCourses(d.courses ?? []); })
      .catch(() => { if (!cancelled) setCourses([]); });
    return () => { cancelled = true; };
  }, []);

  const shown = useMemo(() => (courses ?? []).filter((c) => language === "All" || c.language === language), [courses, language]);

  if (!courses) return <TowerLoading label="Loading courses" />;

  if (courses.length === 0) {
    const ask = supportHref();
    return (
      <div className="rounded-lg border border-dashed border-line-strong bg-surface p-10 text-center">
        <GraduationCap className="mx-auto h-10 w-10 text-muted" />
        <p className="mt-3 text-lg font-bold">Courses are coming soon</p>
        <p className="mt-1 text-muted">We&apos;re preparing courses in English and Twi on MikroTik, hotspots and running a WiFi business.</p>
        {ask && (
          <a href={ask} className="mt-5 inline-block rounded-lg border border-line-strong px-5 py-2.5 text-sm font-semibold hover:bg-soft">
            Ask to be told when they start
          </a>
        )}
      </div>
    );
  }

  return (
    <div>
      <LanguageTabs value={language} onChange={setLanguage} />

      {shown.length === 0 ? (
        <p className="mt-6 rounded-lg border border-dashed border-line-strong bg-surface p-8 text-center text-muted">
          No {language} courses yet. They&apos;re coming soon.
        </p>
      ) : (
        <div className="mt-6 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {shown.map((c) => {
            const hasPreview = !!c.previewUrl || c.previewLessons.length > 0;
            return (
              <article key={c.id} className="flex flex-col overflow-hidden rounded-lg border border-line bg-surface" data-testid="public-course">
                <div className="relative">
                  {c.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- any web address the super admin pastes
                    <img src={c.imageUrl} alt="" className="h-44 w-full object-cover" loading="lazy" />
                  ) : (
                    <div className="flex h-44 items-center justify-center bg-primary text-on-primary">
                      <GraduationCap className="h-14 w-14" />
                    </div>
                  )}
                  {hasPreview && (
                    <button
                      type="button"
                      onClick={() => setPreview(c)}
                      className="absolute inset-0 flex items-center justify-center bg-slate-950/0 transition hover:bg-slate-950/30"
                      aria-label={`Watch a preview of ${c.title}`}
                    >
                      <span className="flex items-center gap-2 rounded-full bg-surface/95 px-4 py-2 text-sm font-bold text-ink shadow">
                        <PlayCircle size={18} /> Watch preview
                      </span>
                    </button>
                  )}
                </div>
                <div className="flex flex-1 flex-col p-6">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <span className="inline-flex items-center gap-1 rounded-full bg-ink px-2.5 py-1 text-surface"><Languages size={12} /> {c.language}</span>
                    <span className="rounded-full bg-soft px-2.5 py-1">{c.level}</span>
                    <span className="rounded-full bg-tint px-2.5 py-1">{priceText(c.price)}</span>
                  </div>
                  <h3 className="mt-3 text-xl font-bold">{c.title}</h3>
                  {c.summary && <p className="mt-2 whitespace-pre-line text-sm leading-6 text-muted">{c.summary}</p>}
                  <div className="mt-4 flex-1 space-y-1.5 text-sm text-ink-2">
                    {c.lessonCount > 0 && (
                      <p className="flex items-center gap-2">
                        <PlayCircle size={15} className="text-muted" /> {c.lessonCount} lessons
                        {c.previewLessons.length > 0 && <span className="text-muted">· {c.previewLessons.length} free to watch</span>}
                      </p>
                    )}
                    {c.format && <p className="flex items-center gap-2"><MapPin size={15} className="text-muted" /> {c.format}</p>}
                    {c.duration && <p className="flex items-center gap-2"><Clock size={15} className="text-muted" /> {c.duration}</p>}
                    {c.startsAt && <p className="flex items-center gap-2"><CalendarDays size={15} className="text-muted" /> Starts {dateText(c.startsAt)}</p>}
                  </div>
                  <div className="mt-6 flex flex-wrap gap-2">
                    {hasPreview && (
                      <button type="button" onClick={() => setPreview(c)} className="rounded-lg border border-line-strong px-4 py-3 text-sm font-semibold hover:bg-soft">
                        Preview
                      </button>
                    )}
                    <Link
                      href={`/learn/dashboard?enroll=${encodeURIComponent(c.id)}`}
                      className="flex-1 whitespace-nowrap rounded-lg bg-primary px-4 py-3 text-center text-sm font-bold text-on-primary transition hover:bg-primary-hover"
                    >
                      {c.price > 0 ? `Enroll · ${priceText(c.price)}` : "Enroll free"}
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {preview && <PreviewModal course={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}
