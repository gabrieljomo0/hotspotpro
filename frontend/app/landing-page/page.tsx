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
import { useState } from "react";
import { InstallAppButton } from "@/components/InstallAppButton";
import { AnnouncementBar } from "@/components/AnnouncementBar";
import { DesktopMenuTab, FooterColumn, MENU_TABS, MobileMenuTabs, whatsappHref } from "@/components/landing/SiteMenu";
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

export default function LandingPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [previewMissing, setPreviewMissing] = useState(false);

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

          <nav className="mx-auto hidden items-center gap-5 xl:flex 2xl:gap-7">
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
              href="#contact"
              className="py-2 text-sm font-medium text-muted transition hover:underline"
            >
              Contact
            </a>

            {MENU_TABS.map((tab) => (
              <DesktopMenuTab key={tab.label} tab={tab} />
            ))}
          </nav>

          <div className="ml-auto hidden shrink-0 items-center gap-3 xl:flex">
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
            className="ml-auto rounded-lg p-2 hover:bg-soft xl:hidden"
            aria-label="Open navigation"
          >
            <Menu size={25} />
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 bg-slate-950/40 xl:hidden">
            <div className="ml-auto h-screen w-[300px] overflow-y-auto border-l border-line bg-surface p-5 text-ink">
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
                <div className="my-3 border-t border-line" />
                <MobileMenuTabs onPick={() => setMobileMenuOpen(false)} />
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
        <div className="mx-auto grid max-w-[1400px] gap-10 px-5 py-14 sm:grid-cols-2 lg:grid-cols-[1.6fr_repeat(5,1fr)] lg:px-8">
          <div>
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-on-primary">
                <Wifi className="h-6 w-6" strokeWidth={2.4} />
              </span>
              <div>
                <p className="text-lg font-bold">HotspotPro</p>
                <p className="text-xs text-slate-400">Billing System</p>
              </div>
            </div>

            <p className="mt-5 max-w-xs leading-7 text-slate-400">
              Hotspot billing and network management for Wi‑Fi businesses. Customers pay with Mobile Money.
            </p>

            <div className="mt-5 space-y-2 text-sm">
              {whatsappHref() && (
                <a className="block font-semibold text-primary hover:underline" href={whatsappHref()} target="_blank" rel="noopener noreferrer">
                  WhatsApp {SUPPORT_PHONE}
                </a>
              )}
              {SUPPORT_EMAIL && (
                <a className="block text-slate-300 hover:underline" href={`mailto:${SUPPORT_EMAIL}`}>
                  {SUPPORT_EMAIL}
                </a>
              )}
            </div>
          </div>

          <FooterColumn
            title="Shop"
            items={[{ label: "All products" }, { label: "Categories" }, { label: "Hotspot estimate" }, { label: "Cart" }, { label: "My orders" }]}
          />

          <FooterColumn
            title="Subscriptions"
            items={[{ label: "ChatGPT" }, { label: "QuillBot" }, { label: "Grammarly" }, { label: "Netflix" }, { label: "All subscriptions" }]}
          />

          <FooterColumn
            title="Learn"
            items={[{ label: "All courses" }, { label: "Twi courses" }, { label: "My courses" }, { label: "Training" }]}
          />

          <FooterColumn
            title="HotspotPro"
            items={[
              { label: "Hotspot billing software", href: "#features" },
              { label: "About us", href: "#about" },
              { label: "Create an account", href: "/login?mode=register" },
              { label: "Login", href: "/login" },
              { label: "Support", href: supportHref() || "#contact" },
            ]}
          />

          <div>
            <p className="font-bold">Contact</p>
            <div className="mt-5 space-y-3 text-sm text-slate-400">
              {SUPPORT_PHONE && <a className="block hover:underline" href={`tel:${SUPPORT_PHONE.replace(/[^0-9+]/g, "")}`}>{SUPPORT_PHONE}</a>}
              {whatsappHref() && <a className="block hover:underline" href={whatsappHref()} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
              {SUPPORT_EMAIL && <a className="block hover:underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>}
              <p>{BUSINESS_LOCATION}</p>
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-[1400px] px-5 pb-8 text-sm text-slate-400 lg:px-8">
          <p>We set up and support hotspot businesses anywhere in Ghana.</p>
        </div>

        <div className="border-t border-white/10">
          <div className="mx-auto flex max-w-[1400px] flex-col justify-between gap-4 px-5 py-6 text-sm text-slate-400 sm:flex-row lg:px-8">
            <div>
              <p>© 2026 HotspotPro. All rights reserved. Powered by Great PJ Enterprise.</p>
              <p className="mt-1 text-xs text-slate-500">{BUSINESS_LOCATION} · Setup and support nationwide</p>
            </div>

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

function LayoutDashboardPreview() {
  return (
    <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-lg border border-line text-ink">
      <BarChart3 size={38} />
    </div>
  );
}