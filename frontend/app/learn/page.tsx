import type { Metadata } from "next";
import Link from "next/link";

import { CourseList } from "@/components/site/CourseList";
import {
  ArrowLeft,
  ChevronRight,
  CreditCard,
  GraduationCap,
  Package,
  Palette,
  Router,
  Ticket,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";

export const metadata: Metadata = { title: "SchoolGhana" };

// Short, public how-to guides for new hotspot owners. The full reference for signed-in owners
// is the dashboard's Documentation page (components/dashboard/documentation/documentationContent.ts).
type Guide = { id: string; title: string; intro: string; icon: LucideIcon; steps: string[] };

const guides: Guide[] = [
  {
    id: "account",
    title: "Create your account",
    icon: UserPlus,
    intro: "Sign up in a minute. No card needed, and your first month is free.",
    steps: [
      "Click Get Started at the top of this page.",
      "Enter your full name and WhatsApp phone number (email is optional), and choose a password.",
      "You land on your dashboard. From there, connect a router, then add packages.",
    ],
  },
  {
    id: "router",
    title: "Connect your MikroTik router",
    icon: Router,
    intro: "HotspotPro runs your hotspot on your own MikroTik router.",
    steps: [
      "In your dashboard, open Routers and click Add Router.",
      "Name the router. Choose New Router to set it up fully, or Existing Router to connect it without touching its current settings. Pick the business or site it belongs to.",
      "Copy the setup command shown, open a terminal on the router (in Winbox or WebFig: New Terminal) and paste it.",
      "Wait a moment. The page checks by itself and shows the router as connected. Use Check Now to check straight away.",
      "Turn on Hotspot, PPPoE or both for that router.",
    ],
  },
  {
    id: "packages",
    title: "Create internet packages",
    icon: Package,
    intro: "Packages are what your customers buy: time, speed, data and price.",
    steps: [
      "Open Packages and click to add one, or start from a ready-made template such as 2 Hours, Daily, Weekly, Monthly or Free Trial.",
      "Set how long it lasts, the speed, any data limit, how many devices can use it, and the price.",
      "Choose which routers it is sold on, or leave it on all of them.",
      "Save. The package now shows on your customers' login page.",
    ],
  },
  {
    id: "vouchers",
    title: "Generate and print vouchers",
    icon: Ticket,
    intro: "Vouchers are prepaid codes you can sell for cash or hand to agents.",
    steps: [
      "Open Vouchers and generate a batch: choose the package, how many, and the code style and length.",
      "Print the batch in one of four designs, or download it as a PDF. Every voucher on a sheet is numbered so you can count them.",
      "A customer types the code on the WiFi login page and gets connected.",
    ],
  },
  {
    id: "payments",
    title: "Take Mobile Money payments",
    icon: CreditCard,
    intro: "Let customers buy a package themselves on the WiFi login page.",
    steps: [
      "Open Settings, then Payments, and choose your payment provider (for example Paystack or Hubtel).",
      "Use one provider for all your sites, or set a different one per site.",
      "Customers pick a package on the login page, pay with Mobile Money or card, and are connected straight away. Each sale shows in Transactions.",
    ],
  },
  {
    id: "portal",
    title: "Design your WiFi login page",
    icon: Palette,
    intro: "This is the page your customers see when they join your WiFi.",
    steps: [
      "Open the hotspot settings for a router or site.",
      "Pick a template, then add your logo and colours.",
      "Choose what customers see: packages, online buying, a free trial button, and more. The preview updates as you go.",
      "Every router in the same site shares this page, so you only set it up once.",
    ],
  },
  {
    id: "agents",
    title: "Add agents and resellers",
    icon: Users,
    intro: "Agents sell vouchers for you and get their own dashboard.",
    steps: [
      "Open Agents and click Add agent. Enter their name, email and phone number.",
      "They get a temporary password to sign in with. Copy their login link and send it to them.",
      "Choose what each agent may do, such as generating vouchers or seeing sales.",
      "People can also apply to be a reseller from your WiFi login page. You approve or reject them under Agents.",
    ],
  },
];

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

      <section className="bg-soft py-16">
        <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
          <p className="font-bold uppercase tracking-widest text-muted">SchoolGhana</p>
          <h1 className="mt-4 max-w-3xl text-4xl font-black leading-tight md:text-5xl">
            Learn in English or Twi
          </h1>
          <p className="mt-4 max-w-2xl text-lg leading-8 text-muted">
            Courses on MikroTik, WiFi hotspots and running a profitable internet business. Watch a free preview of any
            course, then pay once for full access.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#courses" className="rounded-lg bg-primary px-6 py-3 text-sm font-bold text-on-primary transition hover:bg-primary-hover">
              See the courses
            </a>
            <a href="#guides" className="rounded-lg border border-line-strong bg-surface px-6 py-3 text-sm font-semibold transition hover:bg-soft">
              Free setup guides
            </a>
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

      <section id="guides" className="scroll-mt-20 border-t border-line bg-soft py-16">
        <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
          <h2 className="text-3xl font-black">Getting started with HotspotPro</h2>
          <p className="mt-2 text-muted">Free step-by-step guides, from your first router to paying agents.</p>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {guides.map((guide, index) => {
              const Icon = guide.icon;
              return (
                <a
                  key={guide.id}
                  href={`#${guide.id}`}
                  className="group flex items-center gap-3 rounded-lg border border-line bg-surface p-4 transition hover:border-line-strong"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-on-primary">
                    <Icon size={20} />
                  </span>
                  <span className="text-sm font-semibold">
                    <span className="block text-xs font-medium text-muted">Guide {index + 1}</span>
                    {guide.title}
                  </span>
                  <ChevronRight size={16} className="ml-auto text-muted transition group-hover:translate-x-0.5" />
                </a>
              );
            })}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-3xl space-y-14 px-5 py-16 lg:px-8">
        {guides.map((guide, index) => {
          const Icon = guide.icon;
          return (
            <section key={guide.id} id={guide.id} className="scroll-mt-24">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary text-on-primary">
                  <Icon size={22} />
                </span>
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-muted">Guide {index + 1}</p>
                  <h2 className="text-2xl font-black">{guide.title}</h2>
                </div>
              </div>
              <p className="mt-4 text-muted">{guide.intro}</p>
              <ol className="mt-5 space-y-3">
                {guide.steps.map((step, stepIndex) => (
                  <li key={stepIndex} className="flex gap-4">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-bold text-surface">
                      {stepIndex + 1}
                    </span>
                    <span className="pt-0.5 leading-7">{step}</span>
                  </li>
                ))}
              </ol>
            </section>
          );
        })}
      </div>

      <section className="border-t border-line bg-soft py-16">
        <div className="mx-auto flex max-w-[1300px] flex-col items-center gap-5 px-5 text-center lg:px-8">
          <h2 className="text-3xl font-black">Ready to start?</h2>
          <p className="max-w-xl text-muted">Your first month is free. No card needed.</p>
          <Link
            href="/login?mode=register"
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-6 py-3 text-sm font-bold text-on-primary transition hover:bg-primary-hover"
          >
            Get Started <ChevronRight size={17} />
          </Link>
        </div>
      </section>
    </main>
  );
}
