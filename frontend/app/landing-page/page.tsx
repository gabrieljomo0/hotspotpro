"use client";

import { platformMoney } from "@/lib/platformMoney";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  ChevronRight,
  Mail,
  Menu,
  Router,
  Smartphone,
  Ticket,
  Users,
  Wifi,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { InstallAppButton } from "@/components/InstallAppButton";
import { LandingShop } from "@/app/shop/LandingShop";
import { LandingTeam, type Builder } from "./LandingTeam";
import { LandingPlans } from "@/app/hotspot-plan/LandingPlans";
import { LandingIsp } from "@/app/isp/LandingIsp";
import { LandingInstallers } from "@/app/installers/InstallerFinder";
import { LandingReviews } from "@/app/reviews/LandingReviews";
import { AnnouncementBar } from "@/components/AnnouncementBar";
import { SIGNED_OUT_FLAG } from "@/lib/signOut";
import { BUSINESS_LOCATION } from "@/lib/siteContact";
import { bestContact, waNumber, withSiteContacts } from "@/lib/useSupport";

// What HotspotPro does, in a few words each (no long descriptions).
const services = [
  { title: "Sell WiFi vouchers", icon: Ticket },
  { title: "Mobile Money and card payments", icon: Smartphone },
  { title: "Agents who sell for you", icon: Users },
  { title: "Router monitoring", icon: Router },
  { title: "SMS to customers", icon: Mail },
  { title: "Sales reports", icon: BarChart3 },
];

// Free photos (Unsplash License), loaded from Unsplash.
const PHOTOS = {
  hero: { id: "photo-1675167850273-1301ef017798", alt: "A young woman in Accra enjoying music on her phone" },
  places: [
    { id: "photo-1620829813573-7c9e1877706f", alt: "A student in Kumasi working on a laptop", label: "Schools and hostels" },
    { id: "photo-1742006157466-dffc5d6575ec", alt: "Two friends checking their phones on a road", label: "Towns and communities" },
    { id: "photo-1614249702451-df0ca26a4d93", alt: "A man on a Ghanaian beach using his phone", label: "Markets and beaches" },
  ],
  contact: { id: "photo-1687794504223-8bdc02e25ef6", alt: "Students in a classroom in Accra" },
  campus: [
    { id: "photo-1655720348590-c739c860beed", alt: "University students online with laptops and phones on campus steps" },
    { id: "photo-1648301033733-44554c74ec50", alt: "Students on a campus balcony checking their phones" },
    { id: "photo-1758270704663-9d002a4b42a2", alt: "Two students looking at a phone in a lecture hall" },
  ],
};

// What a campus gets from one hotspot (short points, no figures).
const CAMPUS_POINTS = [
  { title: "Lecture halls, library and hostels", text: "Every router and access point in one dashboard." },
  { title: "Vouchers paid online", text: "Students buy with Mobile Money or card and connect in seconds, day or night." },
  { title: "Fair speed for everyone", text: "Each package has its own speed and data, so no one hogs the line." },
];

function Photo({ id, alt, className, priority }: { id: string; alt: string; className?: string; priority?: boolean }) {
  const src = (w: number) => `https://images.unsplash.com/${id}?auto=format&fit=crop&q=75&w=${w}`;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src(900)}
      srcSet={`${src(500)} 500w, ${src(900)} 900w, ${src(1400)} 1400w`}
      sizes="(min-width: 1024px) 50vw, 100vw"
      alt={alt}
      loading={priority ? "eager" : "lazy"}
      className={className}
    />
  );
}

// Pricing shown here comes from Super admin → Website (free months) and Receive payments (the ways to pay that are on). These are the defaults.
type SiteNavItem = { id: string; label: string; url: string; comingSoon: boolean };
type PublicSite = {
  nav: Record<string, boolean>; customNav: SiteNavItem[]; shopUrl?: string; faq?: { id: string; q: string; a: string }[];
  pricing: { freeMonths: number; percent?: number | null; monthlyFee?: number | null }; currency?: string; charging: boolean;
  /** Support contacts from Super admin → Support team. */
  support?: { whatsapp?: string; phone?: string; email?: string };
  /** The people who build the system (Super admin → Our team), published ones only. */
  builders?: Builder[];
};
/** A Ghana number written 024… becomes 23324… for WhatsApp links. */
const DEFAULT_SITE: PublicSite = { nav: {}, customNav: [], pricing: { freeMonths: 1, percent: 3 }, charging: false };
const monthsText = (n: number) => `${n} month${n === 1 ? "" : "s"}`;
export default function LandingPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [site, setSite] = useState<PublicSite>(DEFAULT_SITE);
  // ISP subscription (Super admin → ISP subscriptions): its menu item and section, when switched on.
  const [isp, setIsp] = useState<{ landing: boolean; feePercent: number } | null>(null);
  // Before the settings load, items that start switched off stay hidden (no flash).
  const show = (key: string) => site.nav[key] ?? !["plan", "shop", "installers", "reviews", "faq", "devices"].includes(key);
  const { percent = null, monthlyFee: fee = null } = site.pricing;
  const freeMonths = site.pricing.freeMonths;

  // Menu items, extra links and pricing set by the super admin (Super admin → Website).
  useEffect(() => {
    let cancelled = false;
    fetch("/api/site", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<PublicSite>) : null))
      .then((d) => { if (!cancelled && d) setSite({ ...DEFAULT_SITE, ...d, pricing: { ...DEFAULT_SITE.pricing, ...d.pricing } }); })
      .catch(() => undefined);
    fetch("/api/isp", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled && d?.landing) setIsp({ landing: true, feePercent: Number(d.feePercent) || 0 }); })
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
    // The HotspotPro Shop (/shop), unless the super admin points Shop at another site.
    { key: "shop", label: "Shop", href: site.shopUrl || "/shop" },
    { key: "plan", label: "Hotspot Plan", href: "/hotspot-plan" },
    { key: "installers", label: "Installers", href: "#installers" },
  ].filter((m) => show(m.key));
  // The contacts from Super admin → Support team, unless they are switched off for this page.
  const { whatsapp, phone, email } = show("contacts") ? withSiteContacts(site.support) : { whatsapp: "", phone: "", email: "" };
  if (isp?.landing) menu.push({ key: "isp", label: "ISP subscription", href: "/isp" });

  // The big footer: about us, the team, support and chat, learning, the shop.
  const talkHref = bestContact({ whatsapp, phone, email });
  const keep = (l: { label: string; href: string; on?: boolean }) => l.on !== false && !!l.href;
  const footerColumns = [
    { title: "Company", links: [
      { label: "About us", href: "#about", on: show("about") },
      { label: "Our team", href: site.builders?.length ? "#our-team" : "/team", on: !!site.builders?.length || show("team") },
      { label: "Features", href: "#features", on: show("features") },
      { label: "Pricing", href: "#pricing", on: show("pricing") },
      { label: "Certified installers", href: "/installers", on: show("installers") },
    ] },
    { title: "Support", links: [
      { label: "Team & support", href: "/team", on: show("team") },
      { label: "Chat on WhatsApp", href: whatsapp ? `https://wa.me/${waNumber(whatsapp)}` : "" },
      { label: phone ? `Call ${phone}` : "", href: phone ? `tel:${phone.replace(/[^0-9+]/g, "")}` : "" },
      { label: email ? "Email us" : "", href: email ? `mailto:${email}` : "" },
      { label: "Questions (FAQ)", href: "#faq", on: show("faq") && (site.faq?.length ?? 0) > 0 },
    ] },
    { title: "Learn", links: [
      { label: "Learn & courses", href: "/learn", on: show("schoolghana") },
      { label: "Hotspot Plan", href: "/hotspot-plan", on: show("plan") },
      { label: "ISP subscription", href: "/isp", on: !!isp?.landing },
    ] },
    { title: show("shop") ? "Shop" : "Account", links: [
      { label: "Device ratings", href: "/reviews", on: show("reviews") },
      { label: "Networking gadgets", href: site.shopUrl || "/shop", on: show("shop") },
      { label: "Your cart", href: "/shop/cart", on: show("shop") && !site.shopUrl },
      { label: "Sign in", href: "/login" },
      { label: "Create account", href: "/login?mode=register" },
    ] },
  ]
    .map((c) => ({ ...c, links: c.links.filter(keep) }))
    .filter((c) => c.links.length > 0);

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
      {show("announcements") && <AnnouncementBar audience="site" />}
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

      <section id="home" hidden={!show("home")} className="bg-surface">
        <div className="mx-auto grid max-w-[1300px] items-center gap-10 px-5 py-12 lg:grid-cols-2 lg:gap-16 lg:px-8 lg:py-20">
          <div className="text-center lg:text-left">
            {!site.charging && show("free") && (
              <p className="inline-block rounded-full bg-tint px-4 py-1.5 text-sm font-bold text-ink" data-testid="free-now">
                Free for now
              </p>
            )}
            <h1 className="mt-5 text-4xl font-black leading-[1.08] tracking-tight sm:text-5xl xl:text-6xl">
              <span className="mb-3 block text-lg font-bold tracking-normal text-muted sm:text-xl">Hotspot Pro by Jomolin</span>
              Run your WiFi business <span className="bg-[linear-gradient(transparent_62%,var(--hp-primary)_62%)]">the simple way.</span>
            </h1>
            <p className="mx-auto mt-5 max-w-md text-lg text-muted lg:mx-0">
              Sell WiFi, get paid online by Mobile Money or card, and watch your routers, all from your phone.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3 lg:justify-start">
              <Link
                href="/login?mode=register"
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-7 py-4 text-base font-bold text-on-primary transition hover:bg-primary-hover"
              >
                Start free
                <ArrowRight size={19} />
              </Link>
              <Link href="/login" className="inline-flex items-center rounded-xl border border-line-strong px-7 py-4 text-base font-semibold transition hover:bg-soft">
                Login
              </Link>
            </div>
          </div>
          <div className="relative">
            <Photo id={PHOTOS.hero.id} alt={PHOTOS.hero.alt} className="aspect-[5/4] w-full rounded-3xl object-cover" priority />
            <div className="absolute -bottom-5 left-5 flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-lg">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-on-primary">
                <Wifi size={20} strokeWidth={2.4} />
              </span>
              <div className="text-left">
                <p className="text-sm font-bold leading-tight">Connected</p>
                <p className="text-xs text-muted">Paid online</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="campus" hidden={!show("campus")} className="border-b border-line bg-soft py-16" data-testid="campus">
        <div className="mx-auto grid max-w-[1300px] items-center gap-10 px-5 lg:grid-cols-[7fr_5fr] lg:px-8">
          <div className="grid grid-cols-3 grid-rows-2 gap-3">
            <div className="relative col-span-2 row-span-2">
              <Photo id={PHOTOS.campus[0].id} alt={PHOTOS.campus[0].alt} className="h-full min-h-[320px] w-full rounded-3xl object-cover" />
            </div>
            <Photo id={PHOTOS.campus[1].id} alt={PHOTOS.campus[1].alt} className="aspect-square h-full w-full rounded-3xl object-cover" />
            <Photo id={PHOTOS.campus[2].id} alt={PHOTOS.campus[2].alt} className="aspect-square h-full w-full rounded-3xl object-cover" />
          </div>
          <div className="text-center lg:text-left">
            <p className="inline-block rounded-full bg-tint px-4 py-1.5 text-sm font-bold">Universities and colleges</p>
            <h2 className="mt-4 text-3xl font-black tracking-tight md:text-4xl">Bring a whole campus online</h2>
            <p className="mt-3 text-lg text-muted">
              Run one hotspot for research, online classes and staying in touch, and manage it from your phone.
            </p>
            <ul className="mt-6 space-y-3 text-left">
              {CAMPUS_POINTS.map((p) => (
                <li key={p.title} className="flex gap-3 rounded-2xl bg-surface p-4">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-on-primary"><Wifi size={16} strokeWidth={2.4} /></span>
                  <span><span className="block font-bold">{p.title}</span><span className="text-sm text-muted">{p.text}</span></span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section id="about" hidden={!show("about")} className="bg-soft py-16">
        <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
          <h2 className="text-center text-3xl font-black tracking-tight md:text-4xl">Made for WiFi businesses everywhere</h2>
          <div className="mt-10 grid gap-5 sm:grid-cols-3">
            {PHOTOS.places.map((p) => (
              <figure key={p.id} className="overflow-hidden rounded-2xl bg-surface">
                <Photo id={p.id} alt={p.alt} className="aspect-[4/3] w-full object-cover" />
                <figcaption className="px-5 py-4 text-center font-bold">{p.label}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      <section id="features" hidden={!show("features")} className="bg-surface py-16">
        <div className="mx-auto max-w-[1100px] px-5 lg:px-8">
          <h2 className="text-center text-3xl font-black tracking-tight md:text-4xl">What you get</h2>
          <div className="mt-10 grid grid-cols-2 gap-4 md:grid-cols-3">
            {services.map(({ title, icon: Icon }) => (
              <div key={title} className="flex flex-col items-center gap-3 rounded-2xl border border-line p-6 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-tint text-ink">
                  <Icon size={23} />
                </span>
                <p className="font-bold">{title}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="pricing" hidden={!show("pricing")} className="bg-soft py-16">
        <div className="mx-auto max-w-[900px] px-5 text-center lg:px-8">
          <h2 className="text-3xl font-black tracking-tight md:text-4xl">Simple pricing</h2>
          <p className="mt-3 text-muted">{percent !== null ? "You pay only when you sell." : "The same price however much you sell."} No card to sign up.</p>
          <div className={`mt-10 grid gap-5 ${percent !== null && fee !== null ? "md:grid-cols-3" : "sm:grid-cols-2"}`}>
            <div className="rounded-2xl border border-line bg-surface p-8">
              <p className="text-sm font-bold uppercase tracking-widest text-muted">{freeMonths === 1 ? "First month" : `First ${monthsText(freeMonths)}`}</p>
              <p className="mt-3 text-5xl font-black">Free</p>
              <p className="mt-2 text-sm text-muted">Every feature</p>
            </div>
            {percent !== null && (
              <div className="rounded-2xl border border-primary bg-tint p-8 ring-2 ring-primary">
                <p className="text-sm font-bold uppercase tracking-widest text-muted">After that</p>
                <p className="mt-3 text-5xl font-black">{percent}%</p>
                <p className="mt-2 text-sm text-muted">of your sales. No sales, nothing to pay.</p>
              </div>
            )}
            {fee !== null && (
              <div className={`rounded-2xl border p-8 ${percent === null ? "border-primary bg-tint ring-2 ring-primary" : "border-line bg-surface"}`}>
                <p className="text-sm font-bold uppercase tracking-widest text-muted">{percent === null ? "After that" : "Or a flat fee"}</p>
                <p className="mt-3 text-5xl font-black">{platformMoney(fee, 0, site.currency)}</p>
                <p className="mt-2 text-sm text-muted">a router each month, however much you sell.</p>
              </div>
            )}
          </div>
          <Link
            href="/login?mode=register"
            className="mt-8 inline-flex items-center gap-2 rounded-xl bg-primary px-7 py-4 font-bold text-on-primary transition hover:bg-primary-hover"
          >
            Start free
            <ArrowRight size={19} />
          </Link>
        </div>
      </section>

      <section id="devices" hidden={!show("devices")} className="bg-surface py-14">
        <div className="mx-auto max-w-[1100px] px-5 text-center lg:px-8">
          <h2 className="text-2xl font-black tracking-tight md:text-3xl">Works with your equipment</h2>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {["MikroTik", "Ruijie", "TP-Link Omada", "UniFi", "Cudy", "Grandstream"].map((d) => (
              <span key={d} className="rounded-full border border-line px-5 py-2 text-sm font-semibold" data-testid="device-card">
                {d}
              </span>
            ))}
          </div>
          <p className="mt-4 text-sm text-muted">MikroTik runs the hotspot. Access points plug in behind it.</p>
        </div>
      </section>

      {show("plan") && <LandingPlans />}
      {isp?.landing && <LandingIsp feePercent={isp.feePercent} />}
      {show("shop") && <LandingShop planOn={show("plan")} shopHref={site.shopUrl || "/shop"} />}
      {show("reviews") && <LandingReviews />}
      {show("installers") && <LandingInstallers />}

      {(site.faq?.length ?? 0) > 0 && (
        <section id="faq" hidden={!show("faq")} className="bg-soft py-16">
          <div className="mx-auto max-w-3xl px-5 lg:px-8">
            <h2 className="text-center text-3xl font-black tracking-tight md:text-4xl">Questions</h2>
            <div className="mt-10 divide-y divide-line rounded-2xl border border-line bg-surface">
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

      <section id="contact" hidden={!show("contact")} className="bg-surface py-16">
        <div className="mx-auto grid max-w-[1100px] items-center gap-8 overflow-hidden rounded-3xl bg-ink text-white md:grid-cols-2">
          <div className="px-8 py-10 text-center md:px-12 md:text-left">
            <h2 className="text-3xl font-black md:text-4xl">Ready to start?</h2>
            <p className="mt-3 text-white/70">Set up in minutes. We are here to help.</p>
            <div className="mt-7 flex flex-wrap justify-center gap-3 md:justify-start">
              <Link href="/login?mode=register" className="inline-flex items-center gap-2 rounded-xl bg-primary px-7 py-4 font-bold text-on-primary hover:bg-primary-hover">
                Start free
                <ArrowRight size={19} />
              </Link>
              {talkHref && (
                <a href={talkHref} {...(/^https?:/.test(talkHref) ? { target: "_blank", rel: "noreferrer" } : {})} className="inline-flex items-center rounded-xl border border-white/30 px-7 py-4 font-semibold hover:bg-white/10">
                  Talk to us
                </a>
              )}
            </div>
          </div>
          <Photo id={PHOTOS.contact.id} alt={PHOTOS.contact.alt} className="hidden h-full min-h-[300px] w-full object-cover md:block" />
        </div>
      </section>

      <footer className="bg-ink text-white" data-testid="site-footer">
        <div className="mx-auto grid max-w-[1300px] gap-10 px-5 py-14 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr] lg:px-8">
          <div>
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-on-primary">
                <Wifi size={21} strokeWidth={2.4} />
              </span>
              <p className="text-xl font-bold">HotspotPro</p>
            </div>
            <p className="mt-4 max-w-xs text-sm text-white/70">
              HotspotPro (Hotspot Pro) by Jomolin: WiFi billing for hotspots, schools, hostels and campuses, wherever you are. Sell vouchers and get paid online.
            </p>
            <Link href="/login?mode=register" className="mt-5 inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover">
              Start free <ArrowRight size={16} />
            </Link>
          </div>
          {footerColumns.map((col) => (
            <nav key={col.title} aria-label={col.title}>
              <p className="text-sm font-bold uppercase tracking-wide text-white/50">{col.title}</p>
              <ul className="mt-4 space-y-3 text-sm">
                {col.links.map((l) => (
                  <li key={l.label}>
                    <a href={l.href} {...(/^https?:/.test(l.href) ? { target: "_blank", rel: "noreferrer" } : {})} className="text-white/85 hover:text-white hover:underline">
                      {l.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        {!!site.builders?.length && <LandingTeam people={site.builders} />}
        <div className="border-t border-white/10">
          <div className="mx-auto flex max-w-[1300px] flex-col items-center gap-3 px-5 py-5 text-xs text-white/60 sm:flex-row sm:justify-between lg:px-8">
            <p>© {new Date().getFullYear()} HotspotPro · {BUSINESS_LOCATION} · Powered by Great PJ Enterprise</p>
            <p className="flex gap-5">
              <Link className="hover:text-white" href="/privacy">Privacy</Link>
              <Link className="hover:text-white" href="/terms">Terms</Link>
            </p>
          </div>
        </div>
      </footer>
      {/* Install stays at the bottom of the site only; users can close it. */}
      {show("install") && <InstallAppButton variant="card" />}
    </main>
  );
}
