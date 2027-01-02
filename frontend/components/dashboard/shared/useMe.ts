"use client";

// Who is signed in (from /api/auth/me), fetched once per page load and shared by every component.

import { useEffect, useState } from "react";

export type Me = {
  authenticated?: boolean;
  name?: string;
  role?: "admin" | "agent";
  super?: boolean;
  /** New features released to every business (Platform Admin → New features); see features.ts. */
  features?: string[];
  /** Not released yet, seen here only because this is a place for testing (the super admin's own business or a testing account). */
  testing?: string[];
  /** May text customers from Wish Customers: the owner or someone allowed settings, while the platform allows it. */
  greets?: boolean;
  /** A business that someone set up and handed over to this owner: no Client Sites or Configuration. */
  managed?: boolean;
  /** The super admin looks after this client's online payments: they cannot change them. */
  payOff?: boolean;
  /** Where the money goes waits for a code sent to their phone. */
  moneyLocked?: boolean;
  /** Still on the default password their installer gave them: money and staff wait until they choose their own. */
  defaultLogin?: { email: string; phone: string } | null;
  /** An approved installer (or the super admin): may build client sites. Others can ask for it there. */
  installs?: boolean;
  /** The same business, for somebody its owner added. */
  setUpFor?: boolean;
  /** What the person who set it up kept back from the owner. */
  clientOff?: ClientPart[];
  /** Name of the person who set up and looks after a managed business. */
  managedBy?: string | null;
  /** Either side ended the connection with that person: HotspotPro does the configuration. */
  installerEnded?: boolean;
  /** What the owner reads out to HotspotPro, who finds the business with it. */
  clientId?: string | null;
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

export type ClientPart = "vouchers" | "packages" | "customers" | "agents" | "money" | "network";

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
 * they are inside it (the client's theme, no Client Sites). The builder does keep Configuration: see noConfiguration.
 */
export function isClientView(me: Me | null | undefined) {
  return !!me?.managed || !!me?.installerView;
}

/** A business that was set up for its owner: they (and the people they add) never have Configuration. */
export const noConfiguration = (me: Me | null | undefined) => !!me?.managed || !!me?.setUpFor;

/** An installer is inside a client's business: where the money goes and who signs in stay with its owner. */
export const moneyIsTheirs = (me: Me | null | undefined) => !!me?.installerView && !me.super;

/** Pages of each part the installer can keep back. The subscription, payments and support access always stay with the owner. */
const PART_PAGES: Record<ClientPart, string[]> = {
  vouchers: ["/dashboards/vouchers"],
  packages: ["/dashboards/packages"],
  customers: ["/dashboards/users", "/dashboards/active-users", "/dashboards/active-sessions"],
  agents: ["/dashboards/agents"],
  money: ["/dashboards/revenue", "/dashboards/transactions", "/dashboards/analytics", "/dashboards/point-of-sale", "/dashboards/orders", "/dashboards/marketing-transactions", "/dashboards/top-sellers", "/dashboards/reports"],
  network: ["/dashboards/my-network", "/dashboards/configuration/pause-internet", "/dashboards/configuration/network-map"],
};
/** A page the installer kept back from this client. */
export const keptBack = (me: Me | null | undefined, href: string | undefined) => {
  const path = (href ?? "").split(/[?#]/)[0]!;
  return !!me?.clientOff?.some((part) => PART_PAGES[part]?.some((base) => path === base || path.startsWith(`${base}/`)));
};

/**
 * Menu sections a system user's role does not use (the server refuses those actions anyway).
 * "network" means: show My Network (routers, passwords, reboot, users) instead of Configuration.
 */
export function staffMenu(me: Me | null | undefined): { hide: Set<string>; network: boolean; settingsItems: Set<string> | null } {
  const role = me?.staff?.role;
  if (!role) return { hide: new Set(), network: false, settingsItems: null };
  const perms = me?.staff?.perms ?? {};
  const can = (k: keyof typeof perms) => role === "administrator" || perms[k] === true;
  const hide = new Set(["Installer"]);
  if (!can("money")) ["Revenue", "Analysis", "Marketing"].forEach((t) => hide.add(t));
  // No router set-up or commands: no Configuration. Customer Support keeps "My Network" (see routers and their passwords).
  const routerWork = can("routers") || can("commands");
  const network = !routerWork && role === "customer-support";
  if (!routerWork && !network) hide.add("Configuration");
  if (role === "administrator") return { hide, network, settingsItems: null };
  const items = ["/dashboards/settings/activity-logs"];
  if (can("settings") || can("gateway")) items.push("/dashboards/settings");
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

/** The name to show for who is signed in: a system user's own, else the owner profile's, else (when that is still
 *  only "Owner" or "Admin") the name they signed up with. */
export function shownNameOf(me: { staff?: unknown; name?: string | null } | null | undefined, profileName: string): string {
  if (me?.staff) return me.name || "System user";
  return /^(owner|admin|administrator)?$/i.test(profileName.trim()) ? me?.name || profileName : profileName;
}
