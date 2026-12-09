"use client";

import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Mail,
  Menu,
  Package,
  PlayCircle,
  RadioTower,
  Router,
  ShieldCheck,
  Smartphone,
  Ticket,
  Users,
  Wifi,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { InstallAppButton } from "@/components/InstallAppButton";
import { AnnouncementBar } from "@/components/AnnouncementBar";
import { SIGNED_OUT_FLAG } from "@/lib/signOut";
import { BUSINESS_LOCATION, SUPPORT_EMAIL, SUPPORT_PHONE, supportHref } from "@/lib/siteContact";

const features = [
  {
    title: "User Management",
    description:
      "Manage customers, monitor active users and view their internet sessions.",
    icon: Users,
  },
  {
    title: "Sell Internet Packages",
    description:
      "Create flexible internet packages and sell them directly to customers.",
    icon: Package,
  },
  {
    title: "Voucher Management",
    description:
      "Generate, manage and monitor voucher codes from one simple dashboard.",
    icon: Ticket,
  },
  {
    title: "Router Monitoring",
    description:
      "Monitor router uptime, connected clients, CPU, memory and network status.",
    icon: Router,
  },
  {
    title: "Payment Tracking",
    description:
      "Track Mobile Money, cash, card and voucher transactions securely.",
    icon: CreditCard,
  },
  {
    title: "Reports and Analytics",
    description:
      "View revenue, package sales, usage and business performance reports.",
    icon: BarChart3,
  },
  {
    title: "Resellers and Agents",
    description:
      "Manage agents, sellers and commissions from one central system.",
    icon: Users,
  },
  {
    title: "SMS and Notifications",
    description:
      "Send messages, package expiry alerts and payment notifications.",
    icon: Mail,
  },
];

const statistics = [
  {
    value: "2,000+",
    label: "Hotspot businesses",
    icon: Users,
  },
  {
    value: "5,000+",
    label: "Routers managed",
    icon: Router,
  },
  {
    value: "1M+",
    label: "Transactions processed",
    icon: CreditCard,
  },
  {
    value: "GH₵ 50M+",
    label: "Revenue processed",
    icon: BarChart3,
  },
];

// Keep in step with the plans in app/dashboards/subscription/page.tsx.
const plans = [
  {
    name: "Starter",
    blurb: "Try it on one router.",
    price: "GH₵ 0",
    items: ["1 router", "Up to 200 vouchers a month", "Vouchers & packages", "Basic support"],
    popular: false,
  },
  {
    name: "Growth",
    blurb: "For a busy hotspot or a few sites.",
    price: "GH₵ 150",
    items: ["Up to 5 routers", "Up to 3,000 vouchers a month", "Vouchers & packages", "Several agent profiles", "Priority support"],
    popular: true,
  },
  {
    name: "Pro",
    blurb: "For installers and small ISPs.",
    price: "GH₵ 450",
    items: ["Unlimited routers", "Unlimited vouchers", "Everything in Growth", "Reseller portal", "Dedicated account manager"],
    popular: false,
  },
];

export default function LandingPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [previewMissing, setPreviewMissing] = useState(false);

  // Just signed out: the landing page now sits where the dashboard was in the history.
  // Open sign-in on top of it, so Back from sign-in comes here.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get(SIGNED_OUT_FLAG) !== "1") return;
    window.history.replaceState(null, "", "/");
    window.location.assign("/login");
  }, []);

  return (
    <main className={`min-h-screen bg-surface text-ink transition-colors`}>
      {/* Shows only when the super admin has posted an announcement for the website */}
      <AnnouncementBar audience="site" />
      <header className="sticky top-0 z-50 border-b border-line bg-surface text-ink">
        <div className="mx-auto flex h-20 max-w-[1500px] items-center px-5 lg:px-8">
          <Link href="/" className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-on-primary">
              <Wifi className="h-6 w-6" strokeWidth={2.4} />
            </span>

            <div>
              <p className="text-xl font-bold leading-none">
                HotspotPro
              </p>

              <p className="mt-1 text-xs text-muted">
                Billing System
              </p>
            </div>
          </Link>

          <nav className="mx-auto hidden items-center gap-10 lg:flex">
            <a
              href="#home"
              className="border-b-2 border-current py-2 text-sm font-semibold"
            >
              Home
            </a>

            <a
              href="#features"
              className="py-2 text-sm font-medium text-muted transition hover:underline"
            >
              Features
            </a>


            <a
              href="#about"
              className="py-2 text-sm font-medium text-muted transition hover:underline"
            >
              About Us
            </a>

            <a
              href="#pricing"
              className="py-2 text-sm font-medium text-muted transition hover:underline"
            >
              Pricing
            </a>

            <a
              href="#contact"
              className="py-2 text-sm font-medium text-muted transition hover:underline"
            >
              Contact
            </a>
          </nav>

          <div className="ml-auto hidden items-center gap-3 lg:flex">
            <Link
              href="/login"
              className="rounded-lg border border-line-strong px-6 py-3 text-sm font-semibold transition hover:bg-soft"
            >
              Login
            </Link>

            <Link
              href="/login?mode=register"
              className="rounded-lg bg-primary px-6 py-3 text-sm font-bold text-on-primary transition hover:bg-primary-hover"
            >
              Get Started
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="ml-auto rounded-lg p-2 hover:bg-soft lg:hidden"
            aria-label="Open navigation"
          >
            <Menu size={25} />
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 bg-slate-950/40 lg:hidden">
            <div className="ml-auto min-h-screen w-[300px] border-l border-line bg-surface p-5 text-ink">
              <div className="flex items-center justify-between">
                <span className="text-lg font-bold">Menu</span>

                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg p-2 hover:bg-white/10"
                >
                  <X size={22} />
                </button>
              </div>

              <nav className="mt-8 space-y-2">
                {[
                  ["Home", "#home"],
                  ["Features", "#features"],
                  ["About Us", "#about"],
                  ["Pricing", "#pricing"],
                  ["Contact", "#contact"],
                ].map(([label, href]) => (
                  <a
                    key={label}
                    href={href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="block rounded-lg px-4 py-3 text-sm font-medium hover:bg-soft"
                  >
                    {label}
                  </a>
                ))}
              </nav>

              <div className="mt-8 space-y-3">
                <Link
                  href="/login"
                  className="block rounded-lg border border-line-strong px-5 py-3 text-center text-sm font-semibold"
                >
                  Login
                </Link>

                <Link
                  href="/login?mode=register"
                  className="block rounded-lg bg-primary px-5 py-3 text-center text-sm font-bold text-on-primary"
                >
                  Get Started
                </Link>
              </div>
            </div>
          </div>
        )}
      </header>

      <section
        id="home"
        className="relative overflow-hidden bg-surface"
      >
        <div className="relative mx-auto grid max-w-[1500px] items-center gap-12 px-5 py-16 lg:grid-cols-[0.8fr_1.2fr] lg:px-8 lg:py-24">
          <div>
            <p className="text-sm font-semibold text-muted">
              Simple hotspot billing solution
            </p>

            <h1 className="mt-5 text-5xl font-black leading-[1.05] tracking-tight md:text-6xl xl:text-7xl">
              Powerful. Simple.
              <br />
              Reliable.
              <br />
              <span className="bg-[linear-gradient(transparent_62%,var(--hp-primary)_62%)]">Hotspot Billing.</span>
            </h1>

            <p className="mt-7 max-w-xl text-lg leading-8 text-muted">
              Manage customers, sell internet packages, generate vouchers,
              track payments and monitor routers from one easy-to-use system.
            </p>

            <div className="mt-8 flex flex-wrap gap-4">
              <Link
                href="/login?mode=register"
                className="inline-flex items-center gap-3 rounded-lg bg-primary px-7 py-4 text-base font-bold text-on-primary transition hover:bg-primary-hover"
              >
                Get Started Free
                <ArrowRight size={20} />
              </Link>

              <a
                href="#features"
                className="inline-flex items-center gap-3 rounded-lg border border-line-strong bg-surface px-7 py-4 text-base font-semibold text-ink transition hover:bg-soft"
              >
                <PlayCircle size={21} />
                View Features
              </a>
            </div>

            <div className="mt-8 flex items-center gap-4">
              <div className="flex -space-x-3">
                {["KM", "AS", "KB", "AD"].map((initials) => (
                  <div
                    key={initials}
                    className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-white bg-slate-800 text-xs font-bold text-white"
                  >
                    {initials}
                  </div>
                ))}
              </div>

              <div>
                <p className="font-bold">2,000+ businesses</p>
                <p className="text-sm text-muted">
                  already growing with HotspotPro
                </p>
              </div>
            </div>
          </div>

          <div className="relative">
            <div className="rounded-[28px] border border-line-strong bg-slate-900 p-3 shadow-2xl">
              <div className="overflow-hidden rounded-[18px] bg-surface">
                {!previewMissing ? (
                  <Image
                    src="/dashboard-preview.png"
                    alt="HotspotPro dashboard preview"
                    width={1600}
                    height={1000}
                    priority
                    className="h-auto w-full"
                    onError={() => setPreviewMissing(true)}
                  />
                ) : (
                  <div className="flex min-h-[430px] items-center justify-center bg-soft p-8 text-center">
                    <div>
                      <LayoutDashboardPreview />
                      <p className="mt-5 font-semibold text-ink-2">
                        HotspotPro Dashboard
                      </p>
                      <p className="mt-2 text-sm text-muted">
                        Add dashboard-preview.png to the public folder.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="mx-auto h-4 w-[80%] rounded-b-full bg-slate-400 shadow-lg" />
          </div>
        </div>
      </section>

      <section
        id="features"
        className="bg-surface py-20"
      >
        <div className="mx-auto max-w-[1500px] px-5 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-sm font-bold uppercase tracking-widest text-muted">
              Everything you need
            </p>

            <h2 className="mt-3 text-3xl font-black tracking-tight md:text-5xl">
              Run your hotspot business with ease
            </h2>

            <p className="mt-5 text-lg leading-8 text-muted">
              Simple tools designed to help you manage your network,
              customers, payments and sales.
            </p>
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((feature) => {
              const Icon = feature.icon;

              return (
                <article
                  key={feature.title}
                  className="rounded-lg border border-line bg-surface p-6"
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-tint text-ink">
                    <Icon size={23} />
                  </div>

                  <h3 className="mt-5 text-lg font-bold">
                    {feature.title}
                  </h3>

                  <p className="mt-3 leading-7 text-muted">
                    {feature.description}
                  </p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="border-y border-line bg-soft py-12">
        <div className="mx-auto grid max-w-[1400px] gap-8 px-5 sm:grid-cols-2 lg:grid-cols-4 lg:px-8">
          {statistics.map((statistic) => {
            const Icon = statistic.icon;

            return (
              <div
                key={statistic.label}
                className="flex items-center justify-center gap-4 lg:justify-start"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-full border border-line-strong">
                  <Icon size={25} />
                </div>

                <div>
                  <p className="text-3xl font-black">{statistic.value}</p>
                  <p className="mt-1 text-sm text-muted">
                    {statistic.label}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section
        id="about"
        className="bg-soft py-20"
      >
        <div className="mx-auto grid max-w-[1300px] items-center gap-12 px-5 lg:grid-cols-2 lg:px-8">
          <div>
            <p className="font-bold uppercase tracking-widest text-muted">
              About HotspotPro
            </p>

            <h2 className="mt-4 text-4xl font-black leading-tight">
              Built to make hotspot management simple
            </h2>

            <p className="mt-6 text-lg leading-8 text-muted">
              HotspotPro gives hotspot owners, installers, agents and
              resellers the tools required to manage internet services from
              one secure platform.
            </p>

            <div className="mt-8 space-y-4">
              {[
                "Manage several routers and branches",
                "Monitor uptime and active users",
                "Accept and track customer payments",
                "Manage installers, resellers and agents",
              ].map((item) => (
                <div key={item} className="flex items-center gap-3">
                  <CheckCircle2 className="text-ink" />
                  <span className="font-medium">{item}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-line bg-slate-950 p-8 text-white">
            <ShieldCheck className="h-14 w-14 text-primary" />

            <h3 className="mt-6 text-3xl font-black">
              Reliable and easy to control
            </h3>

            <p className="mt-5 text-lg leading-8 text-slate-300">
              Monitor router availability, customer activity and revenue
              without switching between several systems.
            </p>

            <Link
              href="/login?mode=register"
              className="mt-8 inline-flex items-center gap-2 rounded-lg bg-surface px-6 py-3 font-bold text-ink"
            >
              Create your account
              <ChevronRight size={19} />
            </Link>
          </div>
        </div>
      </section>

      {/* Pricing: same plans as /dashboards/subscription. Change both together. */}
      <section id="pricing" className="bg-surface py-20">
        <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="font-bold uppercase tracking-widest text-muted">Pricing</p>
            <h2 className="mt-4 text-4xl font-black leading-tight">Simple monthly plans</h2>
            <p className="mt-4 text-lg text-muted">Prices in cedis. Move up or down whenever you like.</p>
          </div>

          <div className="mt-12 grid gap-6 lg:grid-cols-3">
            {plans.map((plan) => (
              <div
                key={plan.name}
                className={`relative flex flex-col rounded-lg border p-8 ${
                  plan.popular ? "border-primary bg-tint ring-2 ring-primary" : "border-line bg-surface"
                }`}
              >
                {plan.popular && (
                  <span className="absolute -top-3 left-8 rounded-full bg-primary px-3 py-1 text-xs font-bold text-on-primary">
                    Most popular
                  </span>
                )}
                <h3 className="text-xl font-bold">{plan.name}</h3>
                <p className="mt-1 text-sm text-muted">{plan.blurb}</p>
                <p className="mt-6 flex items-baseline gap-1">
                  <span className="text-4xl font-black">{plan.price}</span>
                  <span className="text-muted">/ month</span>
                </p>
                <div className="mt-6 flex-1 space-y-3 border-t border-line pt-6">
                  {plan.items.map((item) => (
                    <div key={item} className="flex items-center gap-3 text-sm">
                      <CheckCircle2 size={18} className="shrink-0 text-ink" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
                <Link
                  href="/login?mode=register"
                  className={`mt-8 inline-flex items-center justify-center gap-2 rounded-lg px-6 py-3 text-sm font-bold transition ${
                    plan.popular
                      ? "bg-primary text-on-primary hover:bg-primary-hover"
                      : "border border-line-strong hover:bg-soft"
                  }`}
                >
                  Get Started
                  <ChevronRight size={17} />
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section
        id="contact"
        className="bg-surface py-20"
      >
        <div className="mx-auto flex max-w-[1300px] flex-col items-center justify-between gap-10 rounded-lg border border-line p-8 md:p-12 lg:flex-row">
          <div>
            <h2 className="text-3xl font-black md:text-4xl">
              Ready to grow your hotspot business?
            </h2>

            <p className="mt-4 text-lg text-muted">
              Create your account and begin managing your hotspot network.
            </p>

            <div className="mt-7 flex flex-wrap gap-4">
              <Link
                href="/login?mode=register"
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-7 py-4 font-bold text-on-primary hover:bg-primary-hover"
              >
                Get Started
                <ArrowRight size={19} />
              </Link>

              {supportHref() && (
                <a
                  href={supportHref()}
                  className="inline-flex items-center gap-2 rounded-xl border border-line-strong px-7 py-4 font-semibold"
                >
                  Contact Support
                </a>
              )}
            </div>
          </div>

          <div className="flex h-48 w-64 items-center justify-center rounded-lg border border-line">
            <RadioTower className="h-24 w-24" />
          </div>
        </div>
      </section>

      <footer className="bg-ink text-white">
        <div className="mx-auto grid max-w-[1400px] gap-10 px-5 py-14 sm:grid-cols-2 lg:grid-cols-4 lg:px-8">
          <div>
            <div className="flex items-center gap-3">
              <Wifi
                className="h-8 w-8"
                strokeWidth={2}
              />

              <div>
                <p className="text-lg font-bold">HotspotPro</p>
                <p className="text-xs text-slate-400">Billing System</p>
              </div>
            </div>

            <p className="mt-5 max-w-xs leading-7 text-slate-400">
              A simple hotspot billing and network management platform for
              modern internet businesses.
            </p>
          </div>

          <div>
            <p className="font-bold">Product</p>
            <div className="mt-5 space-y-3 text-sm text-slate-400">
              <a className="block hover:underline" href="#features">
                Features
              </a>
              <Link className="block hover:underline" href="/login">
                Login
              </Link>
            </div>
          </div>

          <div>
            <p className="font-bold">Company</p>
            <div className="mt-5 space-y-3 text-sm text-slate-400">
              <a className="block hover:underline" href="#pricing">
                Pricing
              </a>
              <a className="block hover:underline" href="#about">
                About Us
              </a>
              <a className="block hover:underline" href="#contact">
                Contact
              </a>
              <Link className="block hover:underline" href="/privacy">
                Privacy Policy
              </Link>
            </div>
          </div>

          <div>
            <p className="font-bold">Portals</p>
            <div className="mt-5 space-y-3 text-sm text-slate-400">
              <Link className="block hover:underline" href="/login">
                Admin Login
              </Link>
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
      <InstallAppButton variant="card" />
    </main>
  );
}

function LayoutDashboardPreview() {
  return (
    <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-lg border border-line text-ink">
      <BarChart3 size={38} />
    </div>
  );
}