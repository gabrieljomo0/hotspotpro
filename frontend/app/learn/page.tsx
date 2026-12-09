import type { Metadata } from "next";
import Link from "next/link";

import { CourseList } from "@/components/site/CourseList";
import { ArrowLeft, ChevronRight, CreditCard, GraduationCap, Languages, PlayCircle, Smartphone, UserPlus, type LucideIcon } from "lucide-react";

export const metadata: Metadata = { title: "SchoolGhana" };

const steps: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: UserPlus, title: "Create a free account", text: "Sign up with your name, email and password. Choose English or Twi." },
  { icon: PlayCircle, title: "Watch a free preview", text: "Every course has a short snippet and free lessons you can watch first." },
  { icon: CreditCard, title: "Pay once", text: "Pay with Mobile Money or card and every lesson opens for you." },
  { icon: Smartphone, title: "Learn anywhere", text: "On your phone or laptop, at your own pace. Your progress is saved." },
];

/** A drawn picture of learning: a laptop playing a lesson, a learner, and English/Twi greetings. */
function LearningPicture() {
  return (
    <svg viewBox="0 0 520 400" role="img" aria-label="A learner watching a video lesson on a laptop, with greetings in English and Twi" className="h-auto w-full max-w-[520px]">
      {/* backdrop */}
      <circle cx="270" cy="205" r="170" className="fill-tint" />
      <circle cx="430" cy="70" r="26" className="fill-primary" opacity="0.35" />
      <circle cx="80" cy="330" r="18" className="fill-primary" opacity="0.35" />

      {/* laptop */}
      <rect x="120" y="105" width="300" height="190" rx="14" className="fill-ink" />
      <rect x="134" y="119" width="272" height="160" rx="6" className="fill-surface" />
      {/* video area */}
      <rect x="146" y="131" width="248" height="104" rx="6" className="fill-primary" />
      <circle cx="270" cy="183" r="26" className="fill-surface" />
      <path d="M262 170 L285 183 L262 196 Z" className="fill-ink" />
      {/* progress bar + lesson lines */}
      <rect x="146" y="245" width="248" height="6" rx="3" className="fill-soft" />
      <rect x="146" y="245" width="150" height="6" rx="3" className="fill-ink" />
      <rect x="146" y="259" width="120" height="7" rx="3.5" className="fill-line-strong" />
      <rect x="146" y="270" width="80" height="5" rx="2.5" className="fill-line" />
      {/* base */}
      <path d="M95 295 H445 L425 315 H115 Z" className="fill-ink" />
      <rect x="240" y="295" width="60" height="6" rx="3" className="fill-line-strong" />

      {/* learner (from behind, at the laptop) */}
      <circle cx="455" cy="255" r="22" className="fill-ink" />
      <path d="M420 345 C420 300 490 300 490 345 Z" className="fill-primary" />
      <rect x="436" y="226" width="38" height="8" rx="4" className="fill-ink" />
      <path d="M443 226 L455 214 L467 226 Z" className="fill-ink" />

      {/* speech bubbles: English and Twi */}
      <g>
        <rect x="40" y="70" width="128" height="44" rx="12" className="fill-surface stroke-line-strong" strokeWidth="2" />
        <path d="M120 114 L132 128 L136 114 Z" className="fill-surface stroke-line-strong" strokeWidth="2" strokeLinejoin="round" />
        <rect x="118" y="112" width="20" height="4" className="fill-surface" />
        <text x="104" y="98" textAnchor="middle" className="fill-ink" fontSize="16" fontWeight="800">Welcome!</text>
      </g>
      <g>
        <rect x="350" y="20" width="132" height="44" rx="12" className="fill-ink" />
        <path d="M384 64 L380 78 L396 64 Z" className="fill-ink" />
        <text x="416" y="48" textAnchor="middle" className="fill-surface" fontSize="16" fontWeight="800">Akwaaba!</text>
      </g>

      {/* graduation cap */}
      <g transform="translate(40 200)">
        <path d="M0 20 L40 4 L80 20 L40 36 Z" className="fill-ink" />
        <path d="M16 27 V42 C16 50 64 50 64 42 V27 L40 36 Z" className="fill-ink" opacity="0.85" />
        <path d="M74 22 V44" className="stroke-primary" strokeWidth="3" strokeLinecap="round" />
        <circle cx="74" cy="47" r="4" className="fill-primary" />
      </g>
    </svg>
  );
}

export default function LearnPage() {
  return (
    <main className="min-h-screen bg-surface text-ink">
      <header className="sticky top-0 z-50 border-b border-line bg-surface">
        <div className="mx-auto flex h-20 max-w-[1300px] items-center gap-4 px-5 lg:px-8">
          <Link href="/" className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-on-primary">
              <GraduationCap className="h-6 w-6" strokeWidth={2.2} />
            </span>
            <span>
              <span className="block text-xl font-bold leading-none">SchoolGhana</span>
              <span className="mt-1 block text-xs text-muted">by HotspotPro</span>
            </span>
          </Link>
          <Link href="/" className="ml-auto hidden items-center gap-2 text-sm font-medium text-muted hover:underline sm:flex">
            <ArrowLeft size={16} /> Back to home
          </Link>
          <Link
            href="/learn/account"
            className="ml-auto rounded-lg border border-line-strong px-5 py-2.5 text-sm font-semibold transition hover:bg-soft sm:ml-0"
          >
            Sign in
          </Link>
          <Link
            href="/learn/account?mode=signup"
            className="hidden rounded-lg bg-primary px-5 py-2.5 text-sm font-bold text-on-primary transition hover:bg-primary-hover sm:block"
          >
            Sign up to learn
          </Link>
        </div>
      </header>

      <section className="bg-soft py-14">
        <div className="mx-auto grid max-w-[1300px] items-center gap-10 px-5 lg:grid-cols-2 lg:px-8">
          <div>
            <p className="font-bold uppercase tracking-widest text-muted">SchoolGhana</p>
            <h1 className="mt-4 max-w-3xl text-4xl font-black leading-tight md:text-5xl">Learn in English or Twi</h1>
            <p className="mt-4 max-w-2xl text-lg leading-8 text-muted">
              Courses on MikroTik, WiFi hotspots and running a profitable internet business. Watch a free preview of any
              course, then pay once for full access.
            </p>
            <div className="mt-6 flex flex-wrap gap-2 text-sm font-semibold">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5"><Languages size={15} /> English &amp; Twi</span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5"><PlayCircle size={15} /> Free previews</span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5"><Smartphone size={15} /> Learn on your phone</span>
            </div>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#courses" className="rounded-lg bg-primary px-6 py-3 text-sm font-bold text-on-primary transition hover:bg-primary-hover">
                See the courses
              </a>
              <Link href="/learn/account?mode=signup" className="rounded-lg border border-line-strong bg-surface px-6 py-3 text-sm font-semibold transition hover:bg-soft">
                Create a free account
              </Link>
            </div>
          </div>
          <div className="flex justify-center lg:justify-end">
            <LearningPicture />
          </div>
        </div>
      </section>

      <section id="courses" className="scroll-mt-20 py-16">
        <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
          <h2 className="text-3xl font-black">Courses</h2>
          <p className="mt-2 text-muted">
            Sign up free, enroll, and follow the lessons in your own learning dashboard.{" "}
            <Link href="/learn/dashboard" className="font-semibold text-ink underline">Go to my learning</Link>
          </p>
          <div className="mt-8">
            <CourseList />
          </div>
        </div>
      </section>

      <section className="border-t border-line bg-soft py-16">
        <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
          <h2 className="text-3xl font-black">How SchoolGhana works</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(({ icon: Icon, title, text }, i) => (
              <div key={title} className="rounded-lg border border-line bg-surface p-6">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary text-on-primary"><Icon size={22} /></span>
                  <span className="text-sm font-bold text-muted">Step {i + 1}</span>
                </div>
                <h3 className="mt-4 text-lg font-bold">{title}</h3>
                <p className="mt-1 text-sm leading-6 text-muted">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-line py-16">
        <div className="mx-auto flex max-w-[1300px] flex-col items-center gap-5 px-5 text-center lg:px-8">
          <h2 className="text-3xl font-black">Ready to learn?</h2>
          <p className="max-w-xl text-muted">Signing up is free. Watch the previews, then pick the course you want.</p>
          <Link
            href="/learn/account?mode=signup"
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-6 py-3 text-sm font-bold text-on-primary transition hover:bg-primary-hover"
          >
            Sign up to learn <ChevronRight size={17} />
          </Link>
        </div>
      </section>
    </main>
  );
}
