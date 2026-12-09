"use client";

// The platform (super admin) area. It is built from the same pieces as the business dashboard so the two look like
// one product: the same left sidebar (colors, spacing, active link), the same white top bar, the same page background.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Activity, Building2, CloudUpload, CreditCard, FlaskConical, GraduationCap, Inbox, LayoutDashboard, LogOut, School, Megaphone, Menu, Settings, Users, Wallet, Wifi, Globe2, Mail, Calculator, BadgeCheck, PanelTop } from "lucide-react";

import { ThemePicker } from "@/components/dashboard/layout/ThemePicker";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { signOutAndLeave } from "@/lib/signOut";

const NAV = [
  { href: "/super-admin", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/super-admin/earnings", label: "My earnings", icon: Wallet },
  { href: "/super-admin/businesses", label: "Businesses", icon: Building2 },
  { href: "/super-admin/requests", label: "Requests", icon: Inbox },
  { href: "/super-admin/people", label: "People", icon: Users },
  { href: "/super-admin/payments", label: "Customer payments", icon: CreditCard },
  { href: "/super-admin/activity", label: "Activity", icon: Activity },
  { href: "/super-admin/landing-menu", label: "Landing menu", icon: PanelTop },
  { href: "/super-admin/website", label: "Website", icon: Globe2 },
  { href: "/super-admin/subscribers", label: "Subscribers", icon: Mail },
  { href: "/super-admin/hotspot-plans", label: "Hotspot plans", icon: Calculator },
  { href: "/super-admin/installers", label: "Installers", icon: BadgeCheck },
  { href: "/super-admin/announcements", label: "Announcements", icon: Megaphone },
  { href: "/super-admin/courses", label: "Courses", icon: GraduationCap },
  { href: "/super-admin/learners", label: "Learners", icon: School },
  { href: "/super-admin/releases", label: "Releases", icon: CloudUpload },
  { href: "/super-admin/in-progress", label: "In progress", icon: FlaskConical },
  { href: "/super-admin/settings", label: "Settings", icon: Settings },
];

export default function SuperAdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { darkMode, theme } = useDashboard();
  const [name, setName] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);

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
        className={`fixed inset-y-0 left-0 z-50 h-screen w-[270px] overflow-y-auto overflow-x-hidden border-r border-line-strong bg-soft text-ink shadow-[6px_0_24px_rgba(26,26,26,0.05)] transition-all duration-300 lg:sticky lg:top-0 lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-20 items-center border-b border-line-strong px-5">
          <div className="flex min-w-0 items-center gap-3 overflow-hidden">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface text-ink">
              <Wifi size={26} strokeWidth={3} />
            </div>
            <div className="min-w-0 whitespace-nowrap">
              <h1 className="truncate text-xl font-bold leading-tight">HotspotPro</h1>
              <p className="mt-1 text-xs text-muted">Platform Admin</p>
            </div>
          </div>
        </div>

        <div className="px-3 py-5">
          <p className="mb-2 px-3 text-xs font-semibold uppercase tracking-[0.16em] text-faint">Platform</p>
          <div className="space-y-1.5">
            {NAV.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm transition-all duration-200 ${
                    isActive(item) ? "bg-surface font-bold text-ink shadow-sm ring-1 ring-line-strong" : "text-ink-2 hover:bg-line hover:text-ink"
                  }`}
                >
                  <Icon size={19} className="shrink-0" />
                  <span className="truncate">{item.label}</span>
                  {item.href === "/super-admin/requests" && waiting > 0 && (
                    <span data-testid="requests-waiting" className="ml-auto rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-on-primary">{waiting}</span>
                  )}
                </Link>
              );
            })}
            <div role="separator" className="mx-2 mt-4 border-t border-line-strong" />
            <Link href="/dashboards" className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm text-ink-2 transition-all duration-200 hover:bg-line hover:text-ink">
              <LayoutDashboard size={19} className="shrink-0" />
              <span className="truncate">My own dashboard</span>
            </Link>
            <div className="mx-1 mt-4 rounded-xl border border-line-strong bg-surface p-3">
              <p className="mb-2 px-2 text-sm font-semibold">Theme</p>
              <ThemePicker />
            </div>
          </div>
        </div>
      </aside>

      <div className="h-screen min-w-0 flex-1 overflow-y-auto">
        <header className="sticky top-0 z-30 flex h-20 items-center border-b border-line bg-surface px-4 md:px-6">
          <button type="button" onClick={() => setMobileOpen(true)} className="mr-3 rounded-xl p-2.5 text-ink-2 transition hover:bg-soft lg:hidden" aria-label="Open sidebar">
            <Menu size={24} />
          </button>
          <p className="text-base font-bold text-ink">{current?.label ?? "Platform"}</p>

          <div className="ml-auto flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-bold leading-tight text-ink">{name || "Super admin"}</p>
              <p className="text-xs leading-tight text-muted">Super admin</p>
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-sm font-bold text-on-primary ring-2 ring-line">
              {(name || "S").trim().charAt(0).toUpperCase()}
            </div>
            <button type="button" onClick={signOut} className="flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-3 text-sm font-semibold text-ink-2 transition hover:bg-soft">
              <LogOut size={17} /> <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>

        <main className="p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
