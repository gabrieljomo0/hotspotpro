"use client";

import { RefreshButton } from "@/components/dashboard/layout/RefreshButton";
// The platform (super admin) area. It is built from the same pieces as the business dashboard so the two look like
// one product: the same left sidebar (colors, spacing, active link), the same white top bar, the same page background.

import { NavArrows } from "@/components/dashboard/shared/NavArrows";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Activity, Building2, Gift, CloudUpload, CreditCard, FlaskConical, GraduationCap, Inbox, LayoutDashboard, LogOut, School, Megaphone, Menu, Settings, Users, Wallet, Router, Wifi, Globe2, Mail, Calculator, ShoppingBag, Satellite, BadgeCheck, PanelTop, PanelLeftClose, PanelLeftOpen, Headset, MessageSquareText,
  MessagesSquare, LifeBuoy } from "lucide-react";

import { ThemePicker } from "@/components/dashboard/layout/ThemePicker";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { signOutAndLeave } from "@/lib/signOut";

type NavItem = { href: string; label: string; icon: typeof Wifi; exact?: boolean };
// Grouped so the menu stays short and fits a laptop screen without scrolling.
const GROUPS: { title: string; items: NavItem[] }[] = [
  { title: "Platform", items: [
    { href: "/super-admin", label: "Overview", icon: LayoutDashboard, exact: true },
    { href: "/super-admin/earnings", label: "My earnings", icon: Wallet },
    { href: "/super-admin/requests", label: "Requests", icon: Inbox },
    { href: "/super-admin/support", label: "Help tickets", icon: LifeBuoy },
    { href: "/super-admin/referrals", label: "Referrals", icon: Gift },
    { href: "/super-admin/activity", label: "Activity", icon: Activity },
  ] },
  { title: "Customers", items: [
    { href: "/super-admin/businesses", label: "Businesses", icon: Building2 },
    { href: "/super-admin/people", label: "People", icon: Users },
    { href: "/super-admin/messages", label: "Messages", icon: MessageSquareText },
    { href: "/super-admin/agent-messages", label: "Agent messages", icon: MessagesSquare },
    { href: "/super-admin/routers", label: "Routers", icon: Router },
    { href: "/super-admin/unfinished-routers", label: "Unfinished routers", icon: Wifi },
    { href: "/super-admin/payments", label: "Customer payments", icon: CreditCard },
    { href: "/super-admin/installers", label: "Installers", icon: BadgeCheck },
  ] },
  { title: "Website", items: [
    { href: "/super-admin/landing-menu", label: "Landing menu", icon: PanelTop },
    { href: "/super-admin/website", label: "Website", icon: Globe2 },
    { href: "/super-admin/team", label: "Support team", icon: Headset },
    { href: "/super-admin/hotspot-plans", label: "Hotspot plans", icon: Calculator },
    { href: "/super-admin/shop", label: "Shop", icon: ShoppingBag },
    { href: "/super-admin/isp", label: "ISP subscriptions", icon: Satellite },
    { href: "/super-admin/subscribers", label: "Subscribers", icon: Mail },
    { href: "/super-admin/announcements", label: "Announcements", icon: Megaphone },
  ] },
  { title: "Learn", items: [
    { href: "/super-admin/courses", label: "Courses", icon: GraduationCap },
    { href: "/super-admin/learners", label: "Learners", icon: School },
  ] },
  { title: "System", items: [
    { href: "/super-admin/releases", label: "Releases", icon: CloudUpload },
    { href: "/super-admin/in-progress", label: "New features", icon: FlaskConical },
    { href: "/super-admin/settings", label: "Settings", icon: Settings },
  ] },
];
const NAV = GROUPS.flatMap((g) => g.items);

export default function SuperAdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { darkMode, theme } = useDashboard();
  const [name, setName] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  // On a computer the sidebar can be hidden for more room; remembered on this device.
  const [sideHidden, setSideHidden] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved choice once on open
    try { setSideHidden(window.localStorage.getItem("hotspotpro:superSidebarHidden") === "1"); } catch { /* storage blocked */ }
  }, []);
  function toggleSide() {
    setSideHidden((h) => {
      try { window.localStorage.setItem("hotspotpro:superSidebarHidden", h ? "0" : "1"); } catch { /* storage blocked */ }
      return !h;
    });
  }

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((me) => setName(me?.name || me?.email || ""))
      .catch(() => undefined);
  }, []);

  useEffect(() => setMobileOpen(false), [pathname]);

  // How many requests wait on the super admin (shown next to "Requests").
  const [waiting, setWaiting] = useState(0);
  useEffect(() => {
    const load = () =>
      fetch("/api/super/requests", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d) setWaiting(d.gateways.filter((g: { handled: boolean }) => !g.handled).length + d.withdrawals.filter((w: { status: string }) => w.status === "pending").length);
        })
        .catch(() => undefined);
    load();
    const timer = setInterval(load, 60000);
    return () => clearInterval(timer);
  }, [pathname]);

  async function signOut() {
    await signOutAndLeave();
  }

  const isActive = (item: (typeof NAV)[number]) => (item.exact ? pathname === item.href : pathname.startsWith(item.href));
  const current = NAV.find(isActive);

  return (
    <div id="dashboard-root" data-theme={theme} className={`flex min-h-screen bg-soft text-ink ${darkMode ? "dark" : ""}`}>
      {mobileOpen && (
        <button type="button" aria-label="Close navigation overlay" onClick={() => setMobileOpen(false)} className="fixed inset-0 z-40 bg-slate-950/60 lg:hidden" />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 h-screen w-[240px] overflow-y-auto overflow-x-hidden border-r border-line-strong bg-soft text-ink shadow-[6px_0_24px_rgba(26,26,26,0.05)] transition-all duration-300 lg:sticky lg:top-0 lg:translate-x-0 ${sideHidden ? "lg:hidden" : ""} ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center border-b border-line-strong px-4">
          <div className="flex min-w-0 items-center gap-3 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface text-ink">
              <Wifi size={20} strokeWidth={3} />
            </div>
            <div className="min-w-0 whitespace-nowrap">
              <h1 className="truncate text-lg font-bold leading-tight">HotspotPro</h1>
              <p className="text-xs text-muted">Platform Admin</p>
            </div>
          </div>
          <button type="button" onClick={toggleSide} className="ml-auto hidden rounded-lg p-2 text-ink-2 transition hover:bg-line lg:flex" aria-label="Hide sidebar" title="Hide sidebar" data-testid="hide-sidebar">
            <PanelLeftClose size={18} />
          </button>
        </div>

        <nav className="px-3 py-2">
          {GROUPS.map((group) => (
            <div key={group.title} className="mb-1">
              <p className="mb-0.5 mt-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">{group.title}</p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-[5px] text-left text-sm transition-colors ${
                        isActive(item) ? "bg-surface font-bold text-ink shadow-sm ring-1 ring-line-strong" : "text-ink-2 hover:bg-line hover:text-ink"
                      }`}
                    >
                      <Icon size={16} className="shrink-0" />
                      <span className="truncate">{item.label}</span>
                      {item.href === "/super-admin/requests" && waiting > 0 && (
                        <span data-testid="requests-waiting" className="ml-auto rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-on-primary">{waiting}</span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
          <div role="separator" className="mx-2 my-2 border-t border-line-strong" />
          <Link href="/dashboards" className="flex w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-sm text-ink-2 transition-colors hover:bg-line hover:text-ink">
            <LayoutDashboard size={16} className="shrink-0" />
            <span className="truncate">My own dashboard</span>
          </Link>
          <div className="mx-1 mt-3 rounded-xl border border-line-strong bg-surface p-2.5">
            <p className="mb-1.5 px-1 text-xs font-semibold">Theme</p>
            <ThemePicker />
          </div>
        </nav>
      </aside>

      <div className="h-screen min-w-0 flex-1 overflow-y-auto">
        <header className="sticky top-0 z-30 flex h-16 items-center border-b border-line bg-surface px-4 md:px-6">
          <button type="button" onClick={() => setMobileOpen(true)} className="mr-3 rounded-xl p-2.5 text-ink-2 transition hover:bg-soft lg:hidden" aria-label="Open sidebar">
            <Menu size={24} />
          </button>
          {sideHidden && (
            <button type="button" onClick={toggleSide} className="mr-3 hidden rounded-xl p-2.5 text-ink-2 transition hover:bg-soft lg:flex" aria-label="Show sidebar" title="Show sidebar" data-testid="show-sidebar">
              <PanelLeftOpen size={22} />
            </button>
          )}
          <NavArrows home="/super-admin" />
          <p className="truncate text-base font-bold text-ink">{current?.label ?? "Platform"}</p>
          <span id="sa-page-info" className="ml-1.5 flex items-center" />

          <div className="ml-auto flex shrink-0 items-center gap-2">
            <RefreshButton />
            <div className="hidden text-right sm:block">
              <p className="text-sm font-bold leading-tight text-ink">{name || "Super admin"}</p>
              <p className="text-xs leading-tight text-muted">Super admin</p>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-sm font-bold text-on-primary ring-2 ring-line">
              {(name || "S").trim().charAt(0).toUpperCase()}
            </div>
            <button type="button" onClick={signOut} className="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink-2 transition hover:bg-soft">
              <LogOut size={17} /> <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>

        <main className="mx-auto max-w-[1400px] p-3 md:p-6">{children}</main>
      </div>
    </div>
  );
}
