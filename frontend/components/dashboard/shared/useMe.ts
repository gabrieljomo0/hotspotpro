"use client";

// Who is signed in (from /api/auth/me), fetched once per page load and shared by every component.

import { useEffect, useState } from "react";

export type Me = {
  authenticated?: boolean;
  name?: string;
  role?: "admin" | "agent";
  super?: boolean;
  /** A business that someone set up and handed over to this owner: no Client Sites or Configuration. */
  managed?: boolean;
  /** Name of the person who set up and looks after a managed business. */
  managedBy?: string | null;
  installer?: { id: string; name: string; home?: string };
  installerView?: { tenantId: string; name: string; mode: "view" | "edit"; setup: boolean } | null;
  viewing?: { id: string; name: string } | null;
  /** A system user the owner added: their role and the sites/routers they may work on. */
  staff?: {
    role: "administrator" | "manager" | "technician" | "financial" | "client" | "customer-support";
    roleName: string;
    /** What their role may do (Settings → Roles). */
    perms?: Partial<Record<"money" | "packages" | "vouchers" | "agents" | "gateway" | "customers" | "routers" | "commands" | "sync" | "settings" | "users", boolean>>;
    allSites: boolean;
    sites: string[];
    routers: string[];
  };
};

let cached: Promise<Me | null> | null = null;

export function loadMe(): Promise<Me | null> {
  if (!cached) {
    cached = fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<Me>) : null))
      .catch(() => null);
  }
  return cached;
}

/**
 * The client's own view of a business: its owner after handover, or the person who built it while
 * they are inside it (they see exactly what the client sees, without Configuration or Client Sites).
 */
export function isClientView(me: Me | null | undefined) {
  return !!me?.managed || !!me?.installerView;
}

/**
 * Sections still being built: only the super admin sees them (in the menu and by address) until they
 * are tested and released to business owners.
 */
export const SUPER_ONLY_SECTIONS = new Set(["Analysis", "Marketing", "Client Sites"]);
export const SUPER_ONLY_PATHS = [
  "/dashboards/analytics",
  "/dashboards/point-of-sale",
  "/dashboards/orders",
  "/dashboards/marketing-transactions",
  "/dashboards/top-sellers",
  "/dashboards/reports",
  "/dashboards/client-sites",
];
export function seesUnreleased(me: Me | null | undefined) {
  return !!me?.super;
}

/**
 * Menu sections a system user's role does not use (the server refuses those actions anyway).
 * "network" means: show My Network (routers, passwords, reboot, users) instead of Configuration.
 */
export function staffMenu(me: Me | null | undefined): { hide: Set<string>; network: boolean; settingsItems: Set<string> | null } {
  const role = me?.staff?.role;
  if (!role) return { hide: new Set(), network: false, settingsItems: null };
  const perms = me?.staff?.perms ?? {};
  const can = (k: keyof typeof perms) => role === "administrator" || perms[k] === true;
  const hide = new Set(["Client Sites"]);
  if (!can("money")) ["Revenue", "Analysis", "Marketing"].forEach((t) => hide.add(t));
  // No router set-up or commands: no Configuration. Customer Support keeps "My Network" (see routers and their passwords).
  const routerWork = can("routers") || can("commands");
  const network = !routerWork && role === "customer-support";
  if (!routerWork && !network) hide.add("Configuration");
  if (role === "administrator") return { hide, network, settingsItems: null };
  const items = ["/dashboards/settings/activity-logs"];
  if (can("settings") || can("gateway")) items.push("/dashboards/settings");
  if (can("settings")) items.push("/dashboards/settings/sms-email");
  if (can("users")) items.push("/dashboards/settings/users", "/dashboards/settings/roles");
  return { hide, network, settingsItems: new Set(items) };
}

/** Settings tabs a system user may open: Payments needs "gateway", the rest "settings". */
export function staffSettingsTab(me: Me | null | undefined, tab: string): boolean {
  const role = me?.staff?.role;
  if (!role || role === "administrator") return true;
  const perms = me?.staff?.perms ?? {};
  return tab === "payments" ? perms.gateway === true : perms.settings === true;
}

export function useMe(): Me | null {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    let live = true;
    void loadMe().then((value) => {
      if (live) setMe(value);
    });
    return () => {
      live = false;
    };
  }, []);
  return me;
}
