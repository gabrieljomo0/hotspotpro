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

// Pricing shown here comes from Super admin → Website (free months, % of sales). These are the defaults.
type SiteNavItem = { id: string; label: string; url: string; comingSoon: boolean };
type PublicSite = { nav: Record<string, boolean>; customNav: SiteNavItem[]; shopUrl?: string; faq?: { id: string; q: string; a: string }[]; pricing: { freeMonths: number; feePercent: number }; charging: boolean };
const DEFAULT_SITE: PublicSite = { nav: {}, customNav: [], pricing: { freeMonths: 1, feePercent: 3 }, charging: false };
const monthsText = (n: number) => `${n} month${n === 1 ? "" : "s"}`;
const feeExamples = [500, 2000, 10000, 50000];
const cedis = (n: number) => `GH₵ ${n.toLocaleString("en-GH")}`;

const pricingQuestions = (fee: number, months: number) => [
  {
    q: "When does the free period start?",
    a: `On the day you register. You get ${monthsText(months)} with every feature.`,
  },
  {
    q: "Do I need a card to sign up?",
    a: "No. Register with your email and phone number and start straight away.",
  },
  {
    q: `What does the ${fee}% apply to?`,
    a: "Online sales (Mobile Money and card payments on your login or buy page) and offline sales (printed vouchers and cash sales you record). Your bill shows the two separately.",
  },
  {
    q: "How and when do I pay?",
    a: "Each bill covers one calendar month and is ready on the 1st of the next month. You can pay it with Mobile Money.",
  },
  {
    q: "Is there a monthly subscription or a minimum?",
    a: "No. If you sell nothing in a month, you pay nothing that month.",
  },
  {
    q: "Can I stop at any time?",
    a: "Yes. There is no contract, and your data stays yours.",
  },
];

export default function LandingPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [previewMissing, setPreviewMissing] = useState(false);
  const [site, setSite] = useState<PublicSite>(DEFAULT_SITE);
  // Before the settings load, items that start switched off stay hidden (no flash).
  const show = (key: string) => site.nav[key] ?? !["plan", "shop", "subscribe", "installers", "faq", "devices"].includes(key);
  const fee = site.pricing.feePercent;
  const feeRate = fee / 100;
  const freeMonths = site.pricing.freeMonths;

  // Menu items, extra links and pricing set by the super admin (Super admin → Website).
  useEffect(() => {
    let cancelled = false;
    fetch("/api/site", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<PublicSite>) : null))
      .then((d) => { if (!cancelled && d) setSite({ ...DEFAULT_SITE, ...d, pricing: { ...DEFAULT_SITE.pricing, ...d.pricing } }); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  const menu = [
    { key: "home", label: "Home", href: "#home" },
    { key: "features", label: "Features", href: "#features" },
    { key: "about", label: "About Us", href: "#about" },
    { key: "pricing", label: "Pricing", href: "#pricing" },
    { key: "schoolghana", label: "Learn", href: "/learn" },
    { key: "contact", label: "Contact", href: "#contact" },
    { key: "shop", label: "Shop", href: site.shopUrl || "" },
    { key: "plan", label: "Hotspot Plan", href: "/hotspot-plan" },
    { key: "installers", label: "Installers", href: "/installers" },
    { key: "subscribe", label: "Subscribe", href: "/subscribe" },
  ].filter((m) => show(m.key));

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

          <nav className="mx-auto hidden items-center gap-6 xl:flex 2xl:gap-9">
            {menu.map((m, i) =>
              !m.href ? (
                <span key={m.key} className="flex items-center gap-1.5 whitespace-nowrap py-2 text-sm font-medium text-muted" title="Coming soon">
                  {m.label}
                  <span className="rounded-full bg-tint px-1.5 py-0.5 text-[10px] font-bold uppercase text-ink">Soon</span>
                </span>
              ) : (
                <a
                  key={m.key}
                  href={m.href}
                  {...(/^https?:/.test(m.href) ? { target: "_blank", rel: "noreferrer" } : {})}
                  className={i === 0 && m.key === "home" ? "whitespace-nowrap border-b-2 border-current py-2 text-sm font-semibold" : "whitespace-nowrap py-2 text-sm font-medium text-muted transition hover:underline"}
                >
                  {m.label}
                </a>
              ),
            )}
            {site.customNav.map((c) =>
              c.comingSoon || !c.url ? (
                <span key={c.id} className="flex items-center gap-1.5 py-2 text-sm font-medium text-muted" title="Coming soon">
                  {c.label}
                  <span className="rounded-full bg-tint px-1.5 py-0.5 text-[10px] font-bold uppercase text-ink">Soon</span>
                </span>
              ) : (
                <a key={c.id} href={c.url} className="py-2 text-sm font-medium text-muted transition hover:underline" {...(/^https?:/.test(c.url) ? { target: "_blank", rel: "noreferrer" } : {})}>
                  {c.label}
                </a>
              ),
            )}
          </nav>

          <div className="ml-auto hidden items-center gap-3 whitespace-nowrap xl:flex">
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
                {menu.map((m) =>
                  !m.href ? (
                    <span key={m.key} className="flex items-center gap-2 rounded-lg px-4 py-3 text-sm font-medium text-muted">
                      {m.label}
                      <span className="rounded-full bg-tint px-1.5 py-0.5 text-[10px] font-bold uppercase text-ink">Soon</span>
                    </span>
                  ) : (
                    <a
                      key={m.key}
                      href={m.href}
                      {...(/^https?:/.test(m.href) ? { target: "_blank", rel: "noreferrer" } : {})}
                      onClick={() => setMobileMenuOpen(false)}
                      className="block rounded-lg px-4 py-3 text-sm font-medium hover:bg-soft"
                    >
                      {m.label}
                    </a>
                  ),
                )}
                {site.customNav.map((c) =>
                  c.comingSoon || !c.url ? (
                    <span key={c.id} className="flex items-center gap-2 rounded-lg px-4 py-3 text-sm font-medium text-muted">
                      {c.label}
                      <span className="rounded-full bg-tint px-1.5 py-0.5 text-[10px] font-bold uppercase text-ink">Soon</span>
                    </span>
                  ) : (
                    <a key={c.id} href={c.url} onClick={() => setMobileMenuOpen(false)} className="block rounded-lg px-4 py-3 text-sm font-medium hover:bg-soft">
                      {c.label}
                    </a>
                  ),
                )}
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
        hidden={!show("features")}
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
        hidden={!show("about")}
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

      {/* Pricing: free first month, then 3% of sales */}
      <section id="pricing" hidden={!show("pricing")} className="bg-surface py-20">
        <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <p className="font-bold uppercase tracking-widest text-muted">Pricing</p>
            {!site.charging && (
              <p className="mx-auto mt-4 inline-block rounded-full bg-tint px-4 py-1.5 text-sm font-bold text-ink" data-testid="free-now">
                HotspotPro is free for now. Nothing to pay until we tell you.
              </p>
            )}
            <h2 className="mt-4 text-4xl font-black leading-tight">Free for {monthsText(freeMonths)}. Then {fee}% of your sales.</h2>
            <p className="mt-4 text-lg leading-8 text-muted">
              No subscription, no setup fee and no card to sign up. Use every feature free for your first {freeMonths === 1 ? "month" : monthsText(freeMonths)}.
              After that, HotspotPro only earns when you earn: {fee}% of your Mobile Money and voucher sales, billed once a month.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link
                href="/login?mode=register"
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-6 py-3 text-sm font-bold text-on-primary transition hover:bg-primary-hover"
              >
                Start free, no card needed
                <ChevronRight size={17} />
              </Link>
              <Link
                href="/login"
                className="rounded-lg border border-line-strong px-6 py-3 text-sm font-semibold transition hover:bg-soft"
              >
                Login
              </Link>
            </div>
          </div>

          <div className="mx-auto mt-12 grid max-w-4xl gap-6 md:grid-cols-2">
            {[
              {
                tag: freeMonths === 1 ? "Month 1" : `Months 1–${freeMonths}`,
                name: "Free",
                price: "GH₵ 0",
                unit: `for ${monthsText(freeMonths)} from sign-up`,
                items: ["Every feature, unlimited routers", "Works with MikroTik routers", "Mobile Money, vouchers and PPPoE", "No card, nothing to cancel"],
                cta: "Register your business",
                popular: false,
              },
              {
                tag: `From month ${freeMonths + 1}`,
                name: "Pay as you earn",
                price: `${fee}%`,
                unit: "of your sales each month",
                items: [`${fee}% of Mobile Money and card sales`, `${fee}% of offline sales: printed vouchers and cash`, "No sales in a month? You pay nothing", "Pay your monthly bill with Mobile Money"],
                cta: "Start free",
                popular: true,
              },
            ].map((plan) => (
              <div
                key={plan.name}
                className={`flex flex-col rounded-lg border p-8 ${
                  plan.popular ? "border-primary bg-tint ring-2 ring-primary" : "border-line bg-surface"
                }`}
              >
                <p className="text-xs font-bold uppercase tracking-widest text-muted">{plan.tag}</p>
                <h3 className="mt-2 text-xl font-bold">{plan.name}</h3>
                <p className="mt-5 text-5xl font-black">{plan.price}</p>
                <p className="mt-1 text-sm text-muted">{plan.unit}</p>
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
                  {plan.cta}
                  <ChevronRight size={17} />
                </Link>
              </div>
            ))}
          </div>

          <div className="mx-auto mt-16 grid max-w-5xl gap-10 lg:grid-cols-2">
            <div>
              <h3 className="text-2xl font-black">What you pay each month</h3>
              <p className="mt-2 text-muted">
                {fee}% of your total sales in the month: Mobile Money, card, printed vouchers and cash. You keep the rest.
              </p>
              <table className="mt-6 w-full overflow-hidden rounded-lg border border-line text-left text-sm">
                <thead className="bg-soft text-muted">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Your sales in a month</th>
                    <th className="px-4 py-3 font-semibold">HotspotPro ({fee}%)</th>
                    <th className="px-4 py-3 font-semibold">You keep</th>
                  </tr>
                </thead>
                <tbody>
                  {feeExamples.map((sales) => (
                    <tr key={sales} className="border-t border-line">
                      <td className="px-4 py-3 font-semibold">{cedis(sales)}</td>
                      <td className="px-4 py-3">{cedis(sales * feeRate)}</td>
                      <td className="px-4 py-3 font-semibold">{cedis(sales * (1 - feeRate))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <h3 className="text-2xl font-black">How billing works</h3>
              <div className="mt-6 divide-y divide-line rounded-lg border border-line">
                {pricingQuestions(fee, freeMonths).map(({ q, a }) => (
                  <details key={q} className="group px-5 py-4">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
                      {q}
                      <ChevronRight size={18} className="shrink-0 text-muted transition group-open:rotate-90" />
                    </summary>
                    <p className="mt-2 text-sm leading-6 text-muted">{a}</p>
                  </details>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="devices" hidden={!show("devices")} className="border-t border-line bg-soft py-20">
        <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <p className="font-bold uppercase tracking-widest text-muted">Supported devices</p>
            <h2 className="mt-4 text-4xl font-black leading-tight">Works with the equipment you already know</h2>
            <p className="mt-4 text-lg leading-8 text-muted">
              A MikroTik router runs your hotspot and billing. Access points from the big brands plug in behind it, so customers get one WiFi login page everywhere.
            </p>
          </div>
          <div className="mx-auto mt-12 grid max-w-5xl gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { name: "MikroTik", role: "Router and hotspot", note: "Fully supported: one-paste setup, vouchers, Mobile Money, PPPoE.", full: true },
              { name: "Ruijie", role: "Access points", note: "Plug in behind your MikroTik. Direct Ruijie Cloud support is coming.", full: false },
              { name: "UniFi", role: "Access points", note: "Plug in behind your MikroTik. Direct UniFi controller support is coming.", full: false },
              { name: "TP-Link Omada", role: "Access points", note: "Plug in behind your MikroTik. Direct Omada controller support is coming.", full: false },
            ].map((d) => (
              <div key={d.name} className={`rounded-lg border p-6 ${d.full ? "border-primary bg-tint ring-2 ring-primary" : "border-line bg-surface"}`} data-testid="device-card">
                <div className="flex flex-col items-start gap-2">
                  <p className="text-xl font-black">{d.name}</p>
                  <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${d.full ? "bg-ink text-surface" : "bg-soft"}`}>{d.full ? "Full support" : "Works with"}</span>
                </div>
                <p className="mt-1 text-sm font-semibold text-muted">{d.role}</p>
                <p className="mt-3 text-sm leading-6">{d.note}</p>
              </div>
            ))}
          </div>
          <p className="mt-6 text-center text-sm text-muted">Cudy, Grandstream and other access points also work behind a MikroTik.</p>
        </div>
      </section>

      {(site.faq?.length ?? 0) > 0 && (
        <section id="faq" hidden={!show("faq")} className="border-t border-line py-20">
          <div className="mx-auto max-w-3xl px-5 lg:px-8">
            <p className="text-center font-bold uppercase tracking-widest text-muted">FAQ</p>
            <h2 className="mt-4 text-center text-4xl font-black leading-tight">Questions people ask</h2>
            <div className="mt-10 divide-y divide-line rounded-lg border border-line">
              {site.faq!.map((f) => (
                <details key={f.id} className="group px-5 py-4" data-testid="faq-item">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
                    {f.q}
                    <ChevronRight size={18} className="shrink-0 text-muted transition group-open:rotate-90" />
                  </summary>
                  <p className="mt-2 whitespace-pre-line text-sm leading-6 text-muted">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}

      <section
        hidden={!show("contact")}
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
              {show("features") && <a className="block hover:underline" href="#features">
                Features
              </a>}
              <Link className="block hover:underline" href="/login">
                Login
              </Link>
            </div>
          </div>

          <div>
            <p className="font-bold">Company</p>
            <div className="mt-5 space-y-3 text-sm text-slate-400">
              {show("pricing") && <a className="block hover:underline" href="#pricing">
                Pricing
              </a>}
              {show("schoolghana") && <Link className="block hover:underline" href="/learn">
                Learn
              </Link>}
              {show("about") && <a className="block hover:underline" href="#about">
                About Us
              </a>}
              {show("contact") && <a className="block hover:underline" href="#contact">
                Contact
              </a>}
              {show("faq") && (site.faq?.length ?? 0) > 0 && <a className="block hover:underline" href="#faq">
                FAQ
              </a>}
              {show("installers") && <Link className="block hover:underline" href="/installers">
                Certified Installers
              </Link>}
              {show("team") && <Link className="block hover:underline" href="/team">
                Team &amp; Support
              </Link>}
              {show("subscribe") && <Link className="block hover:underline" href="/subscribe">
                Subscribe
              </Link>}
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