"use client";

// The courses on the public Learn page. The super admin adds them under Super admin → Courses.
// Enroll opens the learner's own learning dashboard (signing up or in first).

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, Clock, GraduationCap, MapPin, PlayCircle } from "lucide-react";

import { TowerLoading } from "@/components/TowerLoader";
import { supportHref } from "@/lib/siteContact";

type Course = {
  id: string; title: string; summary: string; level: string; format?: string; duration?: string; price: number;
  startsAt?: string; imageUrl?: string; lessonCount: number;
};

const priceText = (n: number) => (n > 0 ? `GH₵ ${n.toLocaleString("en-GH")}` : "Free");
const dateText = (iso: string) => new Date(iso).toLocaleDateString("en-GH", { day: "numeric", month: "long", year: "numeric" });

export function CourseList() {
  const [courses, setCourses] = useState<Course[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/courses", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { courses: [] }))
      .then((d: { courses?: Course[] }) => { if (!cancelled) setCourses(d.courses ?? []); })
      .catch(() => { if (!cancelled) setCourses([]); });
    return () => { cancelled = true; };
  }, []);

  if (!courses) return <TowerLoading label="Loading courses" />;

  if (courses.length === 0) {
    const ask = supportHref();
    return (
      <div className="rounded-lg border border-dashed border-line-strong bg-surface p-10 text-center">
        <GraduationCap className="mx-auto h-10 w-10 text-muted" />
        <p className="mt-3 text-lg font-bold">Courses are coming soon</p>
        <p className="mt-1 text-muted">We&apos;re preparing training on MikroTik, hotspots and running a WiFi business.</p>
        {ask && (
          <a href={ask} className="mt-5 inline-block rounded-lg border border-line-strong px-5 py-2.5 text-sm font-semibold hover:bg-soft">
            Ask to be told when they start
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
      {courses.map((c) => {
        return (
          <article key={c.id} className="flex flex-col overflow-hidden rounded-lg border border-line bg-surface">
            {c.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- any web address the super admin pastes
              <img src={c.imageUrl} alt="" className="h-44 w-full object-cover" loading="lazy" />
            ) : (
              <div className="flex h-44 items-center justify-center bg-primary text-on-primary">
                <GraduationCap className="h-14 w-14" />
              </div>
            )}
            <div className="flex flex-1 flex-col p-6">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span className="rounded-full bg-soft px-2.5 py-1">{c.level}</span>
                <span className="rounded-full bg-tint px-2.5 py-1">{priceText(c.price)}</span>
              </div>
              <h3 className="mt-3 text-xl font-bold">{c.title}</h3>
              {c.summary && <p className="mt-2 whitespace-pre-line text-sm leading-6 text-muted">{c.summary}</p>}
              <div className="mt-4 flex-1 space-y-1.5 text-sm text-ink-2">
                {c.lessonCount > 0 && <p className="flex items-center gap-2"><PlayCircle size={15} className="text-muted" /> {c.lessonCount} lessons</p>}
                {c.format && <p className="flex items-center gap-2"><MapPin size={15} className="text-muted" /> {c.format}</p>}
                {c.duration && <p className="flex items-center gap-2"><Clock size={15} className="text-muted" /> {c.duration}</p>}
                {c.startsAt && <p className="flex items-center gap-2"><CalendarDays size={15} className="text-muted" /> Starts {dateText(c.startsAt)}</p>}
              </div>
              <Link
                href={`/learn/dashboard?enroll=${encodeURIComponent(c.id)}`}
                className="mt-6 inline-flex items-center justify-center rounded-lg bg-primary px-5 py-3 text-sm font-bold text-on-primary transition hover:bg-primary-hover"
              >
                {c.price > 0 ? `Enroll · ${priceText(c.price)}` : "Enroll free"}
              </Link>
            </div>
          </article>
        );
      })}
    </div>
  );
}
