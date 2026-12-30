"use client";

import { RefreshButton } from "@/components/dashboard/layout/RefreshButton";
// The platform (super admin) area. It is built from the same pieces as the business dashboard so the two look like
// one product: the same left sidebar (colors, spacing, active link), the same white top bar, the same page background.

import { NavArrows } from "@/components/dashboard/shared/NavArrows";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { LayoutDashboard, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Wifi } from "lucide-react";

import { ThemePicker } from "@/components/dashboard/layout/ThemePicker";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { signOutAndLeave } from "@/lib/signOut";
import { SuperNav, pageLabel } from "./SuperNav";
import { DASHBOARD_TAB, openDashboard } from "./openDashboard";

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

  // Super admin in the dashboards' own tab (someone went back in it): let the next dashboard open a new one.
  useEffect(() => { if (window.name.startsWith(DASHBOARD_TAB)) window.name = ""; }, []);

  useEffect(() => setMobileOpen(false), [pathname]);

  // Ctrl+K: bring the menu on screen (the phone drawer, or a hidden sidebar) so its search can be used.
  const openMenu = useCallback(() => {
    if (window.matchMedia("(min-width: 1024px)").matches) setSideHidden(false);
    else setMobileOpen(true);
  }, []);
  const closeMenu = useCallback(() => setMobileOpen(false), []);

  async function signOut() {
    await signOutAndLeave();
  }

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

        <nav className="px-3 pb-2">
          <SuperNav onOpenMenu={openMenu} onNavigate={closeMenu} />
          <div role="separator" className="mx-2 my-2 border-t border-line-strong" />
          <button type="button" data-testid="my-own-dashboard" onClick={() => void openDashboard(null).catch(() => window.alert("Could not open your dashboard. Try again."))} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-sm text-ink-2 transition-colors hover:bg-line hover:text-ink">
            <LayoutDashboard size={16} className="shrink-0" />
            <span className="truncate">My own dashboard</span>
          </button>
          <div className="mx-1 mt-3 rounded-xl border border-line-strong bg-surface p-2.5">
            <p className="mb-1.5 px-1 text-xs font-semibold">Theme</p>
            <ThemePicker />
          </div>
        </nav>
      </aside>

      <div id="sa-scroll" className="h-screen min-w-0 flex-1 overflow-y-auto">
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
          <p className="truncate text-base font-bold text-ink">{pageLabel(pathname)}</p>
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
            <button type="button" aria-label="Sign out" onClick={signOut} className="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink-2 transition hover:bg-soft">
              <LogOut size={17} /> <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>

        <main className="mx-auto max-w-[1400px] p-3 md:p-6">{children}</main>
      </div>
    </div>
  );
}
