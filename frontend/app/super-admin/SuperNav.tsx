"use client";

// The super admin menu: pages grouped by job, groups that fold (remembered on this device), and a search
// that finds a page, something inside a page ("captive portal notice", "sign-up", "FAQ") or a business.

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity, UsersRound, BadgeCheck, BookUser, Building2, Calculator, ChevronDown, CloudUpload, CreditCard, Eraser, FlaskConical, Gift, Globe2, GraduationCap, Headset, Inbox, Landmark,
  LayoutDashboard, LifeBuoy, Mail, Megaphone, MessageSquareText, MessagesSquare, Network, PanelTop, Plug, Router, Satellite, Search, Settings, ShoppingBag, Star,
  Users, Wallet, Wifi, X,
} from "lucide-react";

type NavItem = { href: string; label: string; icon: typeof Wifi; exact?: boolean; /** What is on the page, for the search. */ find: string };
const GROUPS: { title: string; items: NavItem[] }[] = [
  { title: "Every day", items: [
    { href: "/super-admin", label: "Overview", icon: LayoutDashboard, exact: true, find: "home dashboard totals voucher sales sign-ups top businesses" },
    { href: "/super-admin/requests", label: "Requests", icon: Inbox, find: "withdrawals shop orders estimates setups installers isp bills waiting approve pay out" },
    { href: "/super-admin/support", label: "Help tickets", icon: LifeBuoy, find: "support chat reply voice note video call problem ai claude key" },
    { href: "/super-admin/activity", label: "Activity", icon: Activity, find: "log history audit sms sent webhook callbacks sign-ins" },
  ] },
  { title: "Businesses", items: [
    { href: "/super-admin/businesses", label: "Businesses", icon: Building2, find: "accounts customers tenants suspend subscription extend plan powered by open dashboard delete" },
    { href: "/super-admin/people", label: "People", icon: Users, find: "users logins owners agents installers staff" },
    { href: "/super-admin/contacts", label: "Contacts", icon: BookUser, find: "phone numbers emails names copy download pdf list whatsapp group invitation owners agents installers" },
    { href: "/super-admin/routers", label: "Routers", icon: Router, find: "mikrotik online offline archived pending" },
    { href: "/super-admin/network", label: "Network", icon: Network, find: "map access points ap clients devices off down red point to point ports fault" },
    { href: "/super-admin/clear", label: "Clear accounts", icon: Eraser, find: "delete remove format reset empty wipe clean businesses examples demo test" },
    { href: "/super-admin/installers", label: "Installers", icon: BadgeCheck, find: "certified applications approve reject client businesses dispatched handed over give back access" },
    { href: "/super-admin/reviews", label: "Device reviews", icon: Star, find: "ratings stars equipment approve reject" },
  ] },
  { title: "Money", items: [
    { href: "/super-admin/receive-payments", label: "Receive payments", icon: Landmark, find: "connect paystack account secret key receiving accounts which account gets the money split collect money subscription price bank momo webhook" },
    { href: "/super-admin/earnings", label: "My earnings", icon: Wallet, find: "income revenue subscriptions paystack renewals" },
    { href: "/super-admin/payments", label: "Customer payments", icon: CreditCard, find: "voucher purchases mobile money momo card paid pending failed" },
    { href: "/super-admin/isp", label: "ISP subscriptions", icon: Satellite, find: "starlink bill fee reminders internet provider" },
    { href: "/super-admin/referrals", label: "Referrals", icon: Gift, find: "commission referrers invite" },
  ] },
  { title: "Messages", items: [
    { href: "/super-admin/messages", label: "Send messages", icon: MessageSquareText, find: "sms text email bulk owners agents installers wifi clients" },
    { href: "/super-admin/message-setup", label: "Message setup", icon: Plug, find: "connect arkesel hubtel bulk sms gateway api key sender name email resend welcome message new account whatsapp automatic" },
    { href: "/super-admin/announcements", label: "Greetings & notices", icon: Megaphone, find: "holiday calendar celebration easter eid independence day wish customers announcements greeting christmas new year sticker video flyer picture notification notice alert advert banner captive portal landing page" },
    { href: "/super-admin/agent-messages", label: "Agent messages", icon: MessagesSquare, find: "agents chat conversations" },
    { href: "/super-admin/subscribers", label: "Subscribers", icon: Mail, find: "newsletter email topics" },
  ] },
  { title: "Shop & courses", items: [
    { href: "/super-admin/shop", label: "Shop", icon: ShoppingBag, find: "orders products items prices upload delivery gadgets" },
    { href: "/super-admin/hotspot-plans", label: "Hotspot plans", icon: Calculator, find: "ready-made setups invoices estimates quote" },
    { href: "/super-admin/courses", label: "Courses & learners", icon: GraduationCap, find: "learn lessons videos training students enrolled sign up password" },
  ] },
  { title: "Website", items: [
    { href: "/super-admin/website", label: "Website", icon: Globe2, find: "pricing charge businesses free faq questions hotspot plan prices site blocking add-on" },
    { href: "/super-admin/landing-menu", label: "Landing page", icon: PanelTop, find: "landing menu navigation links show hide sections parts switch shop on off home campus about features pricing" },
    { href: "/super-admin/our-team", label: "Our team", icon: UsersRound, find: "builders developers people who built the system contributors qualifications photo publish archive landing page footer" },
    { href: "/super-admin/team", label: "Support team", icon: Headset, find: "contacts whatsapp phone email members" },
  ] },
  { title: "System", items: [
    { href: "/super-admin/in-progress", label: "New features", icon: FlaskConical, find: "release testing early access switch on" },
    { href: "/super-admin/releases", label: "Releases", icon: CloudUpload, find: "push test copy revert deploy update" },
    { href: "/super-admin/settings", label: "Settings", icon: Settings, find: "my account password email public sign-up alerts whatsapp groups services server business pages" },
  ] },
];
/** Lists inside the Businesses page that are worth reaching in one step. */
const SHORTCUTS: NavItem[] = [
  { href: "/super-admin/courses?tab=learners", label: "Learners", icon: GraduationCap, find: "students enrolled courses" },
  { href: "/super-admin/routers?show=unfinished", label: "Unfinished routers", icon: Router, find: "setup not finished adding router pending stuck" },
  { href: "/super-admin/businesses?filter=help", label: "Businesses that need help", icon: LifeBuoy, find: "stuck problem" },
  { href: "/super-admin/businesses?filter=norouter", label: "Businesses with no router yet", icon: Router, find: "not added empty account" },
  { href: "/super-admin/businesses?filter=trial", label: "Businesses on trial", icon: Building2, find: "free trial" },
  { href: "/super-admin/businesses?filter=paid", label: "Paying businesses", icon: Building2, find: "paid subscription" },
  { href: "/super-admin/businesses?filter=grace", label: "Businesses in grace", icon: Building2, find: "must renew expired" },
  { href: "/super-admin/businesses?filter=locked", label: "Deactivated businesses", icon: Building2, find: "locked switched off" },
];
const NAV = GROUPS.flatMap((g) => g.items);
const isActive = (item: NavItem, pathname: string) => (item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`));

/** The open page's name, for the top bar. */
export const pageLabel = (pathname: string) => NAV.find((i) => isActive(i, pathname))?.label ?? "Platform";

type Business = { id: string; tag?: string; name: string; owner?: { name?: string; email?: string; phone?: string } | null };
type Result = { href: string; label: string; hint?: string; icon: typeof Wifi };

function search(q: string, businesses: Business[]): Result[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const has = (s: string) => words.every((w) => s.toLowerCase().includes(w));
  const pages = [...NAV, ...SHORTCUTS];
  const byName = pages.filter((i) => has(i.label));
  const inside = pages.filter((i) => !byName.includes(i) && has(`${i.label} ${i.find}`));
  const found = businesses.filter((b) => has(`${b.name} ${b.tag ?? ""} ${b.owner?.name ?? ""} ${b.owner?.email ?? ""} ${b.owner?.phone ?? ""}`)).slice(0, 8);
  return [
    ...byName.map((i) => ({ href: i.href, label: i.label, icon: i.icon })),
    ...found.map((b) => ({ href: `/super-admin/businesses/${b.id}`, label: b.name, hint: b.owner?.name || b.owner?.email || "Business", icon: Building2 })),
    ...inside.map((i) => ({ href: i.href, label: i.label, icon: i.icon })),
  ];
}

const FOLD_KEY = "hotspotpro:superNavFolded";
/** Folded until you choose otherwise, so every group title fits on a laptop screen. */
const FOLDED_AT_FIRST = ["Messages", "Shop & courses", "Website", "System"];

/** onOpenMenu shows the sidebar when it is hidden (Ctrl+K); onNavigate closes the phone menu. */
export function SuperNav({ onOpenMenu, onNavigate }: { onOpenMenu: () => void; onNavigate: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const box = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [pick, setPick] = useState(0);
  const [folded, setFolded] = useState<string[]>(FOLDED_AT_FIRST);
  const [businesses, setBusinesses] = useState<Business[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(window.localStorage.getItem(FOLD_KEY) ?? "null");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved choice once on open
      if (Array.isArray(saved)) setFolded(saved.filter((t): t is string => typeof t === "string"));
    } catch { /* storage blocked */ }
  }, []);
  function fold(title: string) {
    const next = folded.includes(title) ? folded.filter((t) => t !== title) : [...folded, title];
    setFolded(next);
    try { window.localStorage.setItem(FOLD_KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
  }

  // What waits on the super admin, shown next to Requests and Help tickets.
  useEffect(() => {
    const get = (url: string) => fetch(url, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const load = () => {
      void get("/api/super/requests").then((d) => {
        if (d) setCounts((c) => ({ ...c, "/super-admin/requests": (d.items ?? []).filter((r: { waiting: boolean }) => r.waiting).length }));
      });
      void get("/api/super/support").then((d) => { if (d) setCounts((c) => ({ ...c, "/super-admin/support": Number(d.unread) || 0 })); });
    };
    load();
    const timer = setInterval(load, 60000);
    return () => clearInterval(timer);
  }, [pathname]);

  // Ctrl+K (or Cmd+K) jumps to the search from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenMenu();
        setTimeout(() => { box.current?.focus(); box.current?.select(); }, 50);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onOpenMenu]);

  function loadBusinesses() {
    fetch("/api/super/tenants", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setBusinesses(d.tenants); })
      .catch(() => undefined);
  }

  const results = useMemo(() => (q.trim() ? search(q, businesses ?? []) : []), [q, businesses]);
  function done() {
    setQ("");
    setPick(0);
    onNavigate();
  }
  const row = (on: boolean) => `flex w-full items-center gap-2.5 rounded-lg px-3 py-[5px] text-left text-sm transition-colors ${on ? "bg-surface font-bold text-ink shadow-sm ring-1 ring-line-strong" : "text-ink-2 hover:bg-line hover:text-ink"}`;
  const badge = (n: number, testid?: string) => n > 0 && <span data-testid={testid} className="ml-auto rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-on-primary">{n}</span>;

  return (
    <>
      <div className="sticky top-0 z-10 -mx-3 bg-soft px-3 pb-1.5 pt-2">
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            ref={box}
            value={q}
            onFocus={loadBusinesses}
            onChange={(e) => { setQ(e.target.value); setPick(0); }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setQ("");
              if (e.key === "ArrowDown") { e.preventDefault(); setPick((p) => Math.min(p + 1, results.length - 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setPick((p) => Math.max(p - 1, 0)); }
              if (e.key === "Enter" && results[pick]) { router.push(results[pick].href); done(); }
            }}
            placeholder="Find anything"
            aria-label="Find a page or business"
            title="Finds pages, features and businesses (Ctrl+K)"
            className="h-9 w-full rounded-lg border border-line-strong bg-surface pl-9 pr-8 text-sm text-ink outline-none focus:border-focus"
            data-testid="super-search"
          />
          {q && (
            <button type="button" onClick={() => { setQ(""); box.current?.focus(); }} aria-label="Clear search" className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-ink"><X size={14} /></button>
          )}
        </div>
      </div>

      {q.trim() ? (
        <div className="space-y-0.5 pb-1" data-testid="super-search-results">
          {results.map((r, i) => {
            const Icon = r.icon;
            return (
              <Link key={r.href} href={r.href} onClick={done} className={row(i === pick)}>
                <Icon size={16} className="shrink-0" />
                <span className="min-w-0">
                  <span className="block truncate">{r.label}</span>
                  {r.hint && <span className="block truncate text-xs font-normal text-muted">{r.hint}</span>}
                </span>
              </Link>
            );
          })}
          {results.length === 0 && <p className="px-3 py-2 text-sm text-muted">{businesses === null ? "Searching…" : "Nothing found. Try another word."}</p>}
        </div>
      ) : GROUPS.map((group) => {
        const shut = folded.includes(group.title);
        // A folded group still shows the page you are on.
        const items = shut ? group.items.filter((i) => isActive(i, pathname)) : group.items;
        const waiting = group.items.reduce((n, i) => n + (items.includes(i) ? 0 : counts[i.href] ?? 0), 0);
        return (
          <div key={group.title} className="mb-1">
            <button type="button" onClick={() => fold(group.title)} aria-expanded={!shut} className="mt-1 flex w-full items-center rounded-lg px-3 py-1 text-left text-xs font-semibold text-muted transition-colors hover:bg-line hover:text-ink">
              {group.title}
              {badge(waiting)}
              <ChevronDown size={14} className={`${waiting > 0 ? "ml-1.5" : "ml-auto"} shrink-0 transition-transform ${shut ? "-rotate-90" : ""}`} />
            </button>
            <div className="space-y-0.5">
              {items.map((item) => {
                const Icon = item.icon;
                const on = isActive(item, pathname);
                return (
                  <Link key={item.href} href={item.href} onClick={onNavigate} aria-current={on ? "page" : undefined} className={row(on)}>
                    <Icon size={16} className="shrink-0" />
                    <span className="truncate">{item.label}</span>
                    {badge(counts[item.href] ?? 0, item.href === "/super-admin/requests" ? "requests-waiting" : undefined)}
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </>
  );
}
