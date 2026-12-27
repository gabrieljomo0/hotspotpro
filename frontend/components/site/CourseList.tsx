"use client";

// The courses on the public Learn page (/learn). The super admin adds them under
// Super admin → Courses. Anyone can switch between English and Twi courses, watch a course's
// snippet and its free preview lessons; Enroll opens the learner's own dashboard (sign up first).

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Clock, GraduationCap, Languages, Lock, MapPin, PlayCircle, X } from "lucide-react";

import { TowerLoading } from "@/components/TowerLoader";
import { VideoPlayer } from "@/components/site/VideoPlayer";
import { bestContact, useSupport } from "@/lib/useSupport";
import { platformMoney, usePlatformCurrency } from "@/lib/platformMoney";

type PreviewLesson = { id: string; title: string; videoUrl?: string; notes?: string };
type Course = {
  id: string; title: string; summary: string; level: string; format?: string; duration?: string; price: number;
  startsAt?: string; imageUrl?: string; lessonCount: number; language: string; previewUrl?: string; previewLessons: PreviewLesson[];
};

/** A course with a start date still ahead (a live class people book a place on). */
const isUpcoming = (c: Course) => !!c.startsAt && Date.parse(c.startsAt) > Date.now();
const enrollHref = (c: Course) => `/learn/dashboard?enroll=${encodeURIComponent(c.id)}`;
const actionText = (c: Course) => (isUpcoming(c) ? (c.price > 0 ? "Book and pay" : "Book a place") : c.price > 0 ? "Enroll" : "Start learning");
function tagText(c: Course) {
  if (isUpcoming(c)) return `Upcoming · starts ${dateText(c.startsAt!)}`;
  if (c.price <= 0) return "Free course";
  return `${c.language} course`;
}

/** The slider at the top of the courses: upcoming classes first, then the rest. */
function FeaturedSlider({ courses, onPreview }: { courses: Course[]; onPreview: (c: Course) => void }) {
  const slides = useMemo(
    () => [...courses].sort((a, b) => Number(isUpcoming(b)) - Number(isUpcoming(a))).slice(0, 6),
    [courses],
  );
  const [index, setIndex] = useState(0);
  const count = slides.length;

  useEffect(() => {
    if (count < 2) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % count), 7000);
    return () => window.clearInterval(timer);
  }, [count]);

  if (count === 0) return null;
  const c = slides[Math.min(index, count - 1)];
  const hasPreview = !!c.previewUrl || c.previewLessons.length > 0;

  return (
    <div className="relative overflow-hidden rounded-lg border border-line bg-surface" data-testid="featured-slider" aria-roledescription="carousel">
      <div className="grid md:grid-cols-[2fr_3fr]">
        {c.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- any web address the super admin pastes
          <img src={c.imageUrl} alt="" className="h-52 w-full object-cover md:h-full" />
        ) : (
          <div className="flex h-52 items-center justify-center bg-primary text-on-primary md:h-full">
            <GraduationCap className="h-20 w-20" />
          </div>
        )}
        <div className="flex flex-col p-6 md:p-8">
          <p className="text-xs font-bold uppercase tracking-widest text-muted">{tagText(c)}</p>
          <h3 className="mt-2 text-2xl font-black md:text-3xl">{c.title}</h3>
          {c.summary && <p className="mt-3 line-clamp-3 leading-7 text-muted">{c.summary}</p>}
          <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
            <span className="inline-flex items-center gap-1 rounded-full bg-ink px-2.5 py-1 text-surface"><Languages size={12} /> {c.language}</span>
            {c.format && <span className="rounded-full bg-soft px-2.5 py-1">{c.format}</span>}
            {c.lessonCount > 0 && <span className="rounded-full bg-soft px-2.5 py-1">{c.lessonCount} lessons</span>}
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-3 md:mt-auto md:pt-6">
            <span className="text-2xl font-black">{priceText(c.price)}</span>
            <Link href={enrollHref(c)} className="rounded-lg bg-primary px-5 py-3 text-sm font-bold text-on-primary transition hover:bg-primary-hover">
              {actionText(c)}
            </Link>
            {hasPreview && (
              <button type="button" onClick={() => onPreview(c)} className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong px-4 py-3 text-sm font-semibold hover:bg-soft">
                <PlayCircle size={16} /> Watch preview
              </button>
            )}
          </div>
        </div>
      </div>
      {count > 1 && (
        <div className="flex items-center justify-between border-t border-line px-4 py-2">
          <div className="flex gap-1.5">
            {slides.map((s, i) => (
              <button key={s.id} type="button" onClick={() => setIndex(i)} aria-label={`Show ${s.title}`} className={`h-2 rounded-full transition-all ${i === index ? "w-6 bg-ink" : "w-2 bg-line-strong"}`} />
            ))}
          </div>
          <div className="flex gap-1">
            <button type="button" aria-label="Previous course" onClick={() => setIndex((i) => (i - 1 + count) % count)} className="rounded-lg p-2 hover:bg-soft"><ChevronLeft size={18} /></button>
            <button type="button" aria-label="Next course" onClick={() => setIndex((i) => (i + 1) % count)} className="rounded-lg p-2 hover:bg-soft"><ChevronRight size={18} /></button>
          </div>
        </div>
      )}
    </div>
  );
}

export const LANGUAGE_TABS = ["All", "English", "Twi"] as const;
const priceText = (n: number) => (n > 0 ? platformMoney(n, 0) : "Free");
const dateText = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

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
  usePlatformCurrency(); // re-render once the platform currency is known
  const support = useSupport();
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

  const ask = bestContact(support);
  if (!courses) return <TowerLoading label="Loading courses" />;

  if (courses.length === 0) {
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
      <FeaturedSlider courses={courses} onPreview={setPreview} />

      <div className="mt-10">
        <LanguageTabs value={language} onChange={setLanguage} />
      </div>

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
                  {isUpcoming(c) && (
                    <p className="mb-2 text-xs font-bold uppercase tracking-widest text-muted">Upcoming · starts {dateText(c.startsAt!)}</p>
                  )}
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
                      href={enrollHref(c)}
                      className="flex-1 whitespace-nowrap rounded-lg bg-primary px-4 py-3 text-center text-sm font-bold text-on-primary transition hover:bg-primary-hover"
                    >
                      {c.price > 0 ? `${actionText(c)} · ${priceText(c.price)}` : actionText(c)}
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
