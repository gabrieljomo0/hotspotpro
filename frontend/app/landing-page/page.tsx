"use client";

// The public HotspotPro home page. Sunny yellow and charcoal only (no theme switch here).
// Every feature listed on this page exists in the product: keep it that way when editing.

import Image from "next/image";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Building2,
  Cable,
  Check,
  ChevronDown,
  Gift,
  Globe2,
  KeyRound,
  LayoutTemplate,
  Menu,
  MessageSquareText,
  MonitorSmartphone,
  PauseCircle,
  Plug,
  Router,
  ShieldCheck,
  Smartphone,
  Split,
  Store,
  Terminal,
  Ticket,
  UserCog,
  Users,
  Wallet,
  Wifi,
  X,
  Zap,
} from "lucide-react";
import { useState } from "react";
import { InstallAppButton } from "@/components/InstallAppButton";
import { BUSINESS_LOCATION, SUPPORT_EMAIL, SUPPORT_PHONE, supportHref } from "@/lib/siteContact";

const NAV = [
  ["Features", "#features"],
  ["Who it's for", "#who"],
  ["How it works", "#how"],
  ["Pricing", "#pricing"],
  ["FAQ", "#faq"],
] as const;

// The big tiles in the feature grid. "wide" tiles take two columns on large screens.
const coreFeatures = [
  {
    title: "Add a MikroTik in minutes",
    text: "Paste one command into your router's terminal. HotspotPro sets up the hotspot, RADIUS and a secure link back to your dashboard.",
    icon: Terminal,
    wide: true,
  },
  {
    title: "Mobile Money on the login page",
    text: "Customers choose a package, pay with MoMo or card, and go online as soon as the payment comes in.",
    icon: Wallet,
  },
  {
    title: "Vouchers for cash sales",
    text: "Make a batch of codes for any package, print them and sell them by hand. Every code is tracked.",
    icon: Ticket,
  },
  {
    title: "A login page that looks like you",
    text: "Pick a captive portal template, add your logo and colours, and show your packages and prices.",
    icon: LayoutTemplate,
  },
  {
    title: "See who's online and what they use",
    text: "Live users on every router, data used, the sites each voucher visited, and a disconnect button.",
    icon: Activity,
    wide: true,
  },
];

// The short list under "More ways to earn".
const extraFeatures = [
  { title: "Packages & speed limits", text: "Set price, time, speed, data and device limits per package.", icon: Zap },
  { title: "Agents & resellers", text: "Agents sell vouchers from their own portal and you see their sales.", icon: Store },
  { title: "SMS to your customers", text: "Send offers and reminders to the people who bought from you.", icon: MessageSquareText },
  { title: "PPPoE for home users", text: "Bill home and office subscribers next to your hotspot.", icon: Cable },
  { title: "Load balancing", text: "Join two internet lines, like Starlink and fibre, on one MikroTik.", icon: Split },
  { title: "IP binding", text: "Let your CCTV, POS and office PCs online without the login page.", icon: Plug },
  { title: "Remote WinBox", text: "Open your router from anywhere, without driving to site.", icon: KeyRound },
  { title: "Pause internet", text: "Switch a router's hotspot off and on again in one tap.", icon: PauseCircle },
  { title: "Team roles", text: "Give staff their own logins that only show what their job needs.", icon: UserCog },
  { title: "Revenue reports", text: "Sales by day, router, package and agent, ready to print.", icon: BarChart3 },
  { title: "Referrals", text: "Invite another business owner and earn from their sales.", icon: Gift },
  { title: "Access points", text: "Keep track of the access points around each site.", icon: Wifi },
];

const audiences = [
  {
    title: "Shop & hostel owners",
    icon: Building2,
    text: "Cafés, hostels, hotels, salons, churches and estates. Your Wi‑Fi earns money while you serve customers.",
    points: ["Hourly, daily and monthly packages", "Printed vouchers for walk-ins", "Today's sales on your phone"],
  },
  {
    title: "Installers",
    icon: Router,
    text: "You set up hotspots for other people. Run every router from one account and fix problems from afar.",
    points: ["Many routers and locations", "Remote WinBox over a secure link", "Staff logins with roles"],
  },
  {
    title: "Small ISPs",
    icon: Globe2,
    text: "You sell internet to homes and offices. Hotspot and PPPoE customers in one place, with limits enforced for you.",
    points: ["Hotspot and PPPoE billing", "Speed and data limits", "Load balancing across lines"],
  },
];

const steps = [
  { title: "Create your account", text: "Register with your phone number. It takes about a minute." },
  { title: "Connect your MikroTik", text: "Paste the setup command we give you. Your router shows up online." },
  { title: "Add packages and sell", text: "Set your prices, choose a login page and start taking payments." },
];

// Keep in step with the plans in app/dashboards/subscription/page.tsx.
const plans = [
  {
    name: "Starter",
    blurb: "Try it on one router.",
    price: "GH₵ 0",
    items: ["1 router", "Up to 200 vouchers a month", "Vouchers & packages", "Basic support"],
    cta: "Start free",
    popular: false,
  },
  {
    name: "Growth",
    blurb: "For a busy hotspot or a few sites.",
    price: "GH₵ 150",
    items: ["Up to 5 routers", "Up to 3,000 vouchers a month", "Vouchers & packages", "Several agent profiles", "Priority support"],
    cta: "Choose Growth",
    popular: true,
  },
  {
    name: "Pro",
    blurb: "For installers and small ISPs.",
    price: "GH₵ 450",
    items: ["Unlimited routers", "Unlimited vouchers", "Everything in Growth", "Reseller portal", "Dedicated account manager"],
    cta: "Choose Pro",
    popular: false,
  },
];

const faqs = [
  {
    q: "Which routers does HotspotPro work with?",
    a: "MikroTik routers. You add one by pasting a single command into its terminal, and HotspotPro does the rest of the hotspot setup.",
  },
  {
    q: "How do my customers pay?",
    a: "On your login page with Mobile Money or card, and they go online straight after. You can also print vouchers and sell them for cash.",
  },
  {
    q: "Can other people sell vouchers for me?",
    a: "Yes. Add agents and resellers. Each gets their own portal to sell vouchers, and you see what every agent sold.",
  },
  {
    q: "Do I need a computer?",
    a: "No. Every page works on a phone, and you can install HotspotPro on your home screen like an app.",
  },
  {
    q: "Can I manage more than one location?",
    a: "Yes. Add as many routers as your plan allows, see each one's sales and users, and open any of them remotely.",
  },
];

export default function LandingPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [previewMissing, setPreviewMissing] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <main className="min-h-screen bg-surface text-ink">
      {/* Top announcement strip */}
      <div className="bg-primary text-on-primary">
        <div className="mx-auto flex max-w-[1400px] items-center justify-center gap-2 px-5 py-2 text-center text-sm font-semibold">
          <Zap size={15} className="shrink-0" />
          <span>New: see the sites every voucher visited, and how much data it used.</span>
          <Link href="/login?mode=register" className="hidden underline underline-offset-2 sm:inline">
            Try it free
          </Link>
        </div>
      </div>

      <header className="sticky top-0 z-50 border-b border-white/10 bg-ink text-white">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center px-5 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-md bg-primary text-on-primary">
              <Wifi className="h-5 w-5" strokeWidth={2.6} />
            </span>
            <span className="text-lg font-black tracking-tight">
              Hotspot<span className="text-primary">Pro</span>
            </span>
          </Link>

          <nav className="mx-auto hidden items-center gap-8 lg:flex">
            {NAV.map(([label, href]) => (
              <a key={label} href={href} className="text-sm font-medium text-white/70 transition hover:text-white">
                {label}
              </a>
            ))}
          </nav>

          <div className="ml-auto hidden items-center gap-2 lg:flex">
            <Link href="/login" className="rounded-md px-4 py-2 text-sm font-semibold text-white/80 transition hover:text-white">
              Login
            </Link>
            <Link
              href="/login?mode=register"
              className="rounded-md bg-primary px-5 py-2.5 text-sm font-bold text-on-primary transition hover:bg-primary-hover"
            >
              Start free
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="ml-auto rounded-md p-2 hover:bg-white/10 lg:hidden"
            aria-label="Open navigation"
          >
            <Menu size={24} />
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 bg-black/50 lg:hidden">
            <div className="ml-auto min-h-screen w-[300px] bg-surface p-5 text-ink">
              <div className="flex items-center justify-between">
                <span className="text-lg font-bold">Menu</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-md p-2 hover:bg-soft"
                  aria-label="Close navigation"
                >
                  <X size={22} />
                </button>
              </div>
              <nav className="mt-6 space-y-1">
                {NAV.map(([label, href]) => (
                  <a
                    key={label}
                    href={href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="block rounded-md px-4 py-3 text-sm font-medium hover:bg-soft"
                  >
                    {label}
                  </a>
                ))}
              </nav>
              <div className="mt-6 space-y-3">
                <Link href="/login" className="block rounded-md border border-line-strong px-5 py-3 text-center text-sm font-semibold">
                  Login
                </Link>
                <Link
                  href="/login?mode=register"
                  className="block rounded-md bg-primary px-5 py-3 text-center text-sm font-bold text-on-primary"
                >
                  Start free
                </Link>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Hero: charcoal band with a voucher ticket on the right */}
      <section id="home" className="relative overflow-hidden bg-ink text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{ backgroundImage: "radial-gradient(#facc15 1px, transparent 1px)", backgroundSize: "22px 22px" }}
        />
        <div className="relative mx-auto grid max-w-[1400px] items-center gap-14 px-5 pb-20 pt-14 lg:grid-cols-[1.1fr_0.9fr] lg:px-8 lg:pb-28 lg:pt-20">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-white/15 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
              <Router size={14} /> Hotspot billing for MikroTik
            </p>

            <h1 className="mt-6 text-5xl font-black leading-[1.02] tracking-tight md:text-6xl xl:text-7xl">
              Your Wi‑Fi sells.
              <br />
              <span className="text-primary">You get paid.</span>
            </h1>

            <p className="mt-6 max-w-xl text-lg leading-8 text-white/70">
              HotspotPro turns your router into a shop. Customers buy internet on your login page with Mobile Money,
              go online by themselves, and every cedi shows up on your phone.
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/login?mode=register"
                className="inline-flex items-center gap-2 rounded-md bg-primary px-7 py-4 text-base font-bold text-on-primary transition hover:bg-primary-hover"
              >
                Start selling Wi‑Fi
                <ArrowRight size={19} />
              </Link>
              <a
                href="#how"
                className="inline-flex items-center gap-2 rounded-md border border-white/20 px-7 py-4 text-base font-semibold text-white transition hover:bg-white/10"
              >
                See how it works
              </a>
            </div>

            <ul className="mt-10 grid max-w-xl gap-3 text-sm text-white/80 sm:grid-cols-3">
              {[
                [Wallet, "MoMo & card payments"],
                [Smartphone, "Runs on your phone"],
                [Zap, "Set up in minutes"],
              ].map(([Icon, label]) => {
                const I = Icon as typeof Wallet;
                return (
                  <li key={label as string} className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-primary">
                      <I size={15} />
                    </span>
                    {label as string}
                  </li>
                );
              })}
            </ul>
          </div>

          <HeroTicket />
        </div>
      </section>

      {/* Facts strip */}
      <section className="border-b border-line bg-soft">
        <div className="mx-auto grid max-w-[1400px] grid-cols-2 divide-line px-5 py-6 lg:grid-cols-4 lg:divide-x lg:px-8">
          {[
            ["24/7", "sells while you sleep"],
            ["1 command", "to connect a MikroTik"],
            ["MoMo", "and card on the login page"],
            ["0", "computers needed"],
          ].map(([big, small]) => (
            <div key={small} className="px-4 py-3 text-center">
              <p className="text-2xl font-black">{big}</p>
              <p className="mt-1 text-sm text-muted">{small}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Story: wherever people gather */}
      <section className="bg-surface py-20">
        <div className="mx-auto grid max-w-[1300px] items-center gap-12 px-5 lg:grid-cols-2 lg:px-8">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-link">Wherever people gather</p>
            <h2 className="mt-3 text-4xl font-black leading-tight tracking-tight md:text-5xl">
              The people around you already want your Wi‑Fi.
            </h2>
            <p className="mt-5 text-lg leading-8 text-muted">
              Markets, hostels, campuses, lorry stations, churches and shops are full of people on their phones. Give them
              a fast connection, let them pay in seconds, and let HotspotPro look after the rest.
            </p>
            <div className="mt-8 grid gap-3 sm:grid-cols-2">
              {["Your own prices and packages", "Payments straight from the login page", "Every sale on your phone", "Cash vouchers when people prefer"].map(
                (item) => (
                  <div key={item} className="flex items-start gap-3 rounded-md border border-line p-3">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary">
                      <Check size={13} strokeWidth={3} />
                    </span>
                    <span className="text-sm font-medium">{item}</span>
                  </div>
                ),
              )}
            </div>
          </div>

          <div className="relative">
            <div className="absolute -left-4 -top-4 h-full w-full rounded-2xl bg-primary" aria-hidden="true" />
            <div className="relative overflow-hidden rounded-2xl border-2 border-ink bg-surface">
              {!previewMissing ? (
                <Image
                  src="/dashboard-preview.png"
                  alt="The HotspotPro dashboard"
                  width={1600}
                  height={1000}
                  className="h-auto w-full"
                  onError={() => setPreviewMissing(true)}
                />
              ) : (
                <div className="flex min-h-[360px] items-center justify-center bg-soft">
                  <BarChart3 size={48} className="text-muted" />
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Who it's for */}
      <section id="who" className="bg-ink py-20 text-white">
        <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="text-sm font-bold uppercase tracking-[0.18em] text-primary">Who it&apos;s for</p>
              <h2 className="mt-3 text-4xl font-black tracking-tight md:text-5xl">Made for people who run Wi‑Fi</h2>
            </div>
            <p className="max-w-md text-white/60">Whether you have one router in a shop or many on rooftops across town.</p>
          </div>

          <div className="mt-12 grid gap-5 lg:grid-cols-3">
            {audiences.map((a, index) => (
              <article key={a.title} className="relative rounded-2xl border border-white/10 bg-white/[0.04] p-7">
                <span className="absolute right-6 top-5 text-5xl font-black text-white/[0.07]">0{index + 1}</span>
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-on-primary">
                  <a.icon size={24} />
                </span>
                <h3 className="mt-5 text-xl font-bold">{a.title}</h3>
                <p className="mt-3 leading-7 text-white/65">{a.text}</p>
                <ul className="mt-5 space-y-2 border-t border-white/10 pt-5">
                  {a.points.map((p) => (
                    <li key={p} className="flex items-center gap-2 text-sm text-white/85">
                      <Check size={15} className="text-primary" strokeWidth={3} /> {p}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Features: bento grid, then a compact list */}
      <section id="features" className="bg-surface py-20">
        <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-link">Features</p>
            <h2 className="mt-3 text-4xl font-black tracking-tight md:text-5xl">Everything it takes to sell internet</h2>
            <p className="mt-4 text-lg text-muted">Routers, packages, payments and customers, all from one dashboard.</p>
          </div>

          <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {coreFeatures.map((f) => (
              <article
                key={f.title}
                className={`group rounded-2xl border border-line p-7 transition hover:border-ink ${
                  f.wide ? "bg-tint lg:col-span-2" : "bg-soft"
                }`}
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-ink text-primary">
                  <f.icon size={22} />
                </span>
                <h3 className="mt-5 text-xl font-bold">{f.title}</h3>
                <p className="mt-2 max-w-xl leading-7 text-ink-2">{f.text}</p>
              </article>
            ))}
            <article className="flex flex-col justify-between rounded-2xl bg-primary p-7 text-on-primary">
              <ShieldCheck size={30} />
              <div>
                <h3 className="mt-5 text-xl font-bold">Safe by default</h3>
                <p className="mt-2 leading-7">
                  Each business&apos;s data is kept apart, routers talk to us over an encrypted link, and staff only see
                  what their role allows.
                </p>
              </div>
            </article>
          </div>

          <div className="mt-20">
            <h3 className="text-2xl font-black tracking-tight">More ways to earn and save trips</h3>
            <div className="mt-8 grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
              {extraFeatures.map((f) => (
                <div key={f.title} className="flex gap-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-primary text-ink">
                    <f.icon size={18} />
                  </span>
                  <div>
                    <p className="font-bold">{f.title}</p>
                    <p className="mt-1 text-sm leading-6 text-muted">{f.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="bg-primary py-20 text-on-primary">
        <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
          <p className="text-sm font-bold uppercase tracking-[0.18em]">How it works</p>
          <h2 className="mt-3 text-4xl font-black tracking-tight md:text-5xl">Selling Wi‑Fi in three steps</h2>

          <ol className="mt-12 grid gap-6 md:grid-cols-3">
            {steps.map((s, i) => (
              <li key={s.title} className="relative rounded-2xl bg-ink p-7 text-white">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-xl font-black text-on-primary">
                  {i + 1}
                </span>
                <h3 className="mt-5 text-xl font-bold">{s.title}</h3>
                <p className="mt-2 leading-7 text-white/70">{s.text}</p>
                {i < steps.length - 1 && (
                  <ArrowRight className="absolute -right-5 top-1/2 hidden -translate-y-1/2 text-ink md:block" size={28} strokeWidth={3} />
                )}
              </li>
            ))}
          </ol>

          <Link
            href="/login?mode=register"
            className="mt-10 inline-flex items-center gap-2 rounded-md bg-ink px-7 py-4 font-bold text-white transition hover:opacity-90"
          >
            Create my account <ArrowRight size={18} />
          </Link>
        </div>
      </section>

      {/* Phone */}
      <section className="bg-soft py-20">
        <div className="mx-auto grid max-w-[1300px] items-center gap-14 px-5 lg:grid-cols-2 lg:px-8">
          <PhoneMock />
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-link">In your pocket</p>
            <h2 className="mt-3 text-4xl font-black tracking-tight md:text-5xl">Run the whole business from your phone</h2>
            <p className="mt-5 text-lg leading-8 text-muted">
              Check today&apos;s sales on the bus, make a voucher for a walk-in customer, or see who&apos;s online, all
              from the screen in your hand.
            </p>
            <ul className="mt-7 space-y-3">
              {[
                [MonitorSmartphone, "Every page fits a phone screen"],
                [Smartphone, "Install it on your home screen like an app"],
                [Users, "Your staff get their own logins"],
                [Wifi, "Three dashboard themes, including dark"],
              ].map(([Icon, label]) => {
                const I = Icon as typeof Wifi;
                return (
                  <li key={label as string} className="flex items-center gap-3 font-medium">
                    <I size={19} className="text-link" /> {label as string}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </section>

      {/* Pricing: same plans as /dashboards/subscription. Change both together. */}
      <section id="pricing" className="bg-surface py-20">
        <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-link">Pricing</p>
            <h2 className="mt-3 text-4xl font-black tracking-tight md:text-5xl">Start free. Grow when you&apos;re ready.</h2>
            <p className="mt-4 text-lg text-muted">Monthly plans in cedis. Move up or down whenever you like.</p>
          </div>

          <div className="mt-12 grid items-stretch gap-5 lg:grid-cols-3">
            {plans.map((plan) => (
              <article
                key={plan.name}
                className={`relative flex flex-col rounded-2xl p-8 ${
                  plan.popular ? "bg-ink text-white shadow-2xl lg:-my-4 lg:py-12" : "border border-line bg-soft"
                }`}
              >
                {plan.popular && (
                  <span className="absolute -top-3 left-8 rounded-full bg-primary px-3 py-1 text-xs font-black uppercase tracking-wider text-on-primary">
                    Most popular
                  </span>
                )}
                <h3 className="text-lg font-bold">{plan.name}</h3>
                <p className={`mt-1 text-sm ${plan.popular ? "text-white/60" : "text-muted"}`}>{plan.blurb}</p>
                <p className="mt-6 flex items-baseline gap-1">
                  <span className="text-5xl font-black tracking-tight">{plan.price}</span>
                  <span className={plan.popular ? "text-white/60" : "text-muted"}>/ month</span>
                </p>

                <ul className={`mt-7 flex-1 space-y-3 border-t pt-7 ${plan.popular ? "border-white/10" : "border-line"}`}>
                  {plan.items.map((item) => (
                    <li key={item} className="flex items-start gap-3 text-sm">
                      <span
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                          plan.popular ? "bg-primary text-on-primary" : "bg-ink text-primary"
                        }`}
                      >
                        <Check size={12} strokeWidth={3.5} />
                      </span>
                      {item}
                    </li>
                  ))}
                </ul>

                <Link
                  href="/login?mode=register"
                  className={`mt-8 inline-flex items-center justify-center gap-2 rounded-md px-6 py-3.5 font-bold transition ${
                    plan.popular
                      ? "bg-primary text-on-primary hover:bg-primary-hover"
                      : "border-2 border-ink text-ink hover:bg-ink hover:text-white"
                  }`}
                >
                  {plan.cta} <ArrowRight size={17} />
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="bg-soft py-20">
        <div className="mx-auto grid max-w-[1300px] gap-12 px-5 lg:grid-cols-[0.8fr_1.2fr] lg:px-8">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-link">Questions</p>
            <h2 className="mt-3 text-4xl font-black tracking-tight">Asked a lot</h2>
            <p className="mt-4 text-muted">Something else on your mind? Reach us and we&apos;ll help you get set up.</p>
            {supportHref() && (
              <a href={supportHref()} className="mt-6 inline-flex items-center gap-2 font-bold underline underline-offset-4">
                Talk to us <ArrowRight size={16} />
              </a>
            )}
          </div>

          <div className="divide-y divide-line border-y border-line">
            {faqs.map((f, i) => {
              const open = openFaq === i;
              return (
                <div key={f.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(open ? null : i)}
                    aria-expanded={open}
                    className="flex w-full items-center justify-between gap-4 py-5 text-left text-lg font-bold"
                  >
                    {f.q}
                    <ChevronDown size={20} className={`shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
                  </button>
                  {open && <p className="-mt-1 pb-5 leading-7 text-muted">{f.a}</p>}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Final call to action */}
      <section id="contact" className="px-5 pb-20 lg:px-8">
        <div className="relative mx-auto max-w-[1300px] overflow-hidden rounded-3xl bg-ink px-8 py-14 text-white md:px-14">
          <div aria-hidden="true" className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-primary opacity-90" />
          <div className="relative max-w-2xl">
            <h2 className="text-4xl font-black tracking-tight md:text-5xl">Ready to start selling?</h2>
            <p className="mt-4 text-lg text-white/70">Create your account and connect your first router today.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/login?mode=register"
                className="inline-flex items-center gap-2 rounded-md bg-primary px-7 py-4 font-bold text-on-primary hover:bg-primary-hover"
              >
                Start free <ArrowRight size={18} />
              </Link>
              {supportHref() && (
                <a href={supportHref()} className="inline-flex items-center gap-2 rounded-md border border-white/25 px-7 py-4 font-semibold">
                  Contact support
                </a>
              )}
            </div>
          </div>
        </div>
      </section>

      <footer className="bg-ink text-white">
        <div className="mx-auto grid max-w-[1400px] gap-10 px-5 py-14 sm:grid-cols-2 lg:grid-cols-4 lg:px-8">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-md bg-primary text-on-primary">
                <Wifi className="h-5 w-5" strokeWidth={2.6} />
              </span>
              <span className="text-lg font-black">
                Hotspot<span className="text-primary">Pro</span>
              </span>
            </div>
            <p className="mt-5 max-w-xs leading-7 text-slate-400">
              Hotspot billing for MikroTik: packages, vouchers, Mobile Money and live users in one place.
            </p>
          </div>

          <div>
            <p className="font-bold">Product</p>
            <div className="mt-5 space-y-3 text-sm text-slate-400">
              <a className="block hover:underline" href="#features">Features</a>
              <a className="block hover:underline" href="#how">How it works</a>
              <a className="block hover:underline" href="#pricing">Pricing</a>
              <a className="block hover:underline" href="#faq">FAQ</a>
            </div>
          </div>

          <div>
            <p className="font-bold">Account</p>
            <div className="mt-5 space-y-3 text-sm text-slate-400">
              <Link className="block hover:underline" href="/login">Login</Link>
              <Link className="block hover:underline" href="/login?mode=register">Create an account</Link>
              <Link className="block hover:underline" href="/privacy">Privacy Policy</Link>
            </div>
          </div>

          <div>
            <p className="font-bold">Get in touch</p>
            <div className="mt-5 space-y-4 text-sm text-slate-400">
              {SUPPORT_EMAIL && <p><a className="hover:underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></p>}
              {SUPPORT_PHONE && <p>{SUPPORT_PHONE}</p>}
              <p>{BUSINESS_LOCATION}</p>
            </div>
          </div>
        </div>

        <div className="border-t border-white/10">
          <div className="mx-auto flex max-w-[1400px] flex-col justify-between gap-4 px-5 py-6 text-sm text-slate-400 sm:flex-row lg:px-8">
            <p>© 2026 HotspotPro. All rights reserved. Powered by Great PJ Enterprise.</p>
            <div className="flex gap-6">
              <Link href="/privacy">Privacy Policy</Link>
              <Link href="/terms">Terms of Service</Link>
            </div>
          </div>
        </div>
      </footer>
      {/* Install stays at the bottom of the site only; users can close it. */}
      <InstallAppButton />
    </main>
  );
}

// A printed voucher card with a "payment received" note, drawn in HTML.
function HeroTicket() {
  return (
    <div className="relative mx-auto w-full max-w-md">
      <div className="rotate-[-3deg] rounded-2xl bg-primary p-1.5 shadow-[0_30px_60px_rgba(0,0,0,0.45)]">
        <div className="rounded-xl border-2 border-dashed border-ink/25 p-6 text-on-primary">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm font-black uppercase tracking-widest">
              <Wifi size={17} strokeWidth={3} /> Adum Hub Wi‑Fi
            </span>
            <span className="rounded-full bg-ink px-3 py-1 text-xs font-bold text-primary">1 DAY</span>
          </div>
          <p className="mt-6 text-xs font-semibold uppercase tracking-widest opacity-70">Voucher code</p>
          <p className="mt-1 font-mono text-4xl font-black tracking-[0.2em]">7K4-92M</p>
          <div className="my-6 border-t-2 border-dashed border-ink/25" />
          <div className="grid grid-cols-3 gap-2 text-sm">
            <div>
              <p className="opacity-70">Speed</p>
              <p className="font-bold">10 Mbps</p>
            </div>
            <div>
              <p className="opacity-70">Devices</p>
              <p className="font-bold">2</p>
            </div>
            <div>
              <p className="opacity-70">Price</p>
              <p className="font-bold">GH₵ 6</p>
            </div>
          </div>
        </div>
      </div>

      <div className="absolute -bottom-8 -left-4 flex items-center gap-3 rounded-xl bg-surface px-4 py-3 text-ink shadow-xl sm:-left-10">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-green-100 text-green-700">
          <Check size={18} strokeWidth={3} />
        </span>
        <div>
          <p className="text-sm font-bold">MoMo payment received</p>
          <p className="text-xs text-muted">Customer is online</p>
        </div>
      </div>

      <div className="absolute -right-2 -top-6 rounded-xl bg-surface px-4 py-3 text-ink shadow-xl sm:-right-6">
        <p className="text-xs text-muted">Today</p>
        <p className="text-lg font-black">GH₵ 860</p>
      </div>
    </div>
  );
}

// A phone with a small dashboard home screen, drawn in HTML.
function PhoneMock() {
  return (
    <div className="mx-auto w-[290px] rounded-[2.5rem] border-[10px] border-ink bg-ink shadow-2xl">
      <div className="overflow-hidden rounded-[1.8rem] bg-soft">
        <div className="flex items-center justify-between bg-surface px-5 pb-3 pt-5">
          <span className="text-sm font-black">
            Hotspot<span className="text-link">Pro</span>
          </span>
          <span className="h-7 w-7 rounded-full bg-primary" />
        </div>
        <div className="space-y-3 p-4">
          <div className="rounded-xl bg-ink p-4 text-white">
            <p className="text-xs text-white/60">Today&apos;s sales</p>
            <p className="mt-1 text-2xl font-black">GH₵ 860</p>
            <div className="mt-3 flex h-10 items-end gap-1.5">
              {[30, 45, 25, 60, 50, 80, 95].map((h, i) => (
                <span key={i} className="flex-1 rounded-t bg-primary" style={{ height: `${h}%` }} />
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-surface p-3">
              <p className="text-xs text-muted">Online now</p>
              <p className="text-xl font-black">53</p>
            </div>
            <div className="rounded-xl bg-surface p-3">
              <p className="text-xs text-muted">Routers</p>
              <p className="text-xl font-black">3 / 3</p>
            </div>
          </div>
          {[
            ["Day pass · 2 devices", "GH₵ 6"],
            ["2 hours · 1 device", "GH₵ 3"],
            ["Month · 20 Mbps", "GH₵ 90"],
          ].map(([name, price]) => (
            <div key={name} className="flex items-center justify-between rounded-xl bg-surface px-3 py-2.5 text-sm">
              <span className="flex items-center gap-2">
                <Ticket size={15} className="text-link" /> {name}
              </span>
              <span className="font-bold">{price}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
