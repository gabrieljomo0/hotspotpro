// System-user roles and what each may do. The owner switches each permission on or off per role under
// Settings → Roles (saved as "rolePermissions"); the server enforces them (backend/src/server/staff.ts,
// which has the same names and defaults: change one, change the other). Administrator always has
// everything. Every role except Administrator only works on the sites and routers given to that user.

export type Perm = "money" | "packages" | "vouchers" | "agents" | "gateway" | "customers" | "routers" | "commands" | "sync" | "settings" | "users";
export type Perms = Record<Perm, boolean>;

export type PermGroup = { label: string; perms: { key: Perm; label: string; tip: string }[] };

export const PERM_GROUPS: PermGroup[] = [
  {
    label: "Finance & Sales",
    perms: [
      { key: "money", label: "See revenue & payments", tip: "Revenue pages, the payments list and reports." },
      { key: "packages", label: "Create & edit packages", tip: "Add, change and delete packages." },
      { key: "vouchers", label: "Create & edit vouchers", tip: "Make, sell, change and delete vouchers." },
      { key: "agents", label: "Create & edit agents", tip: "Add and change agents, their stock and their payments." },
      { key: "gateway", label: "Payment gateway", tip: "Settings → Payments: the Hubtel keys, who gets paid and agent payout settings. These are for the whole business, so this only works for users given All sites." },
    ],
  },
  {
    label: "Customers & Support",
    perms: [{ key: "customers", label: "Disconnect, block & unblock users", tip: "Act on people connected to the WiFi." }],
  },
  {
    label: "Network",
    perms: [
      { key: "routers", label: "Add, set up & delete routers and sites", tip: "Configuration: routers, sites, access points, hotspot and portal set-up." },
      { key: "commands", label: "Router commands", tip: "Reboot, run commands and other router actions." },
      { key: "sync", label: "Send packages & vouchers to routers", tip: "Push what is sold to the routers." },
    ],
  },
  {
    label: "Settings & Team",
    perms: [
      { key: "settings", label: "Business settings", tip: "Settings: business details, SMS, alerts, web address and the rest (not Payments). These are for the whole business, so this only works for users given All sites." },
      { key: "users", label: "System users & roles", tip: "Add and remove system users inside their own sites and routers. Changing these permissions stays with you and Administrators." },
    ],
  },
];
export const ALL_PERMS: Perm[] = PERM_GROUPS.flatMap((g) => g.perms.map((p) => p.key));

const p = (...on: Perm[]): Perms => Object.fromEntries(ALL_PERMS.map((k) => [k, on.includes(k)])) as Perms;

export type RoleRule = { key: string; name: string; summary: string; shownAs?: string; defaults: Perms; fixed?: boolean };

export const ROLE_RULES: RoleRule[] = [
  { key: "administrator", name: "Administrator", summary: "Everything, on every site and router. Can't be limited.", defaults: p(...ALL_PERMS), fixed: true },
  { key: "manager", name: "Manager", summary: "Runs sales and customers at their sites.", defaults: p("money", "packages", "vouchers", "agents", "customers", "sync") },
  { key: "client", name: "Client", summary: "Runs the WiFi business at their sites.", shownAs: "Admin", defaults: p("money", "packages", "vouchers", "agents", "customers", "sync") },
  { key: "technician", name: "Technician", summary: "Sets up and looks after routers.", defaults: p("routers", "commands", "customers", "sync") },
  { key: "financial", name: "Financial", summary: "Handles selling and money.", defaults: p("money", "packages", "vouchers", "agents", "sync") },
  { key: "customer-support", name: "Customer Support", summary: "Helps customers.", defaults: p("vouchers", "customers") },
];

const ALIASES: Record<string, string> = { "network-technician": "technician", "finance-sales": "financial", employee: "manager" };

/** The rule for a stored role key (old names included; anything unknown gets the least, like the server). */
export function roleRuleOf(key: string | null | undefined): RoleRule {
  const k = ALIASES[String(key ?? "")] ?? String(key ?? "");
  return ROLE_RULES.find((r) => r.key === k) ?? ROLE_RULES[ROLE_RULES.length - 1];
}

export type SavedRolePerms = Record<string, Partial<Record<string, boolean>> | undefined> & { _names?: Record<string, string> };

/** The name people with this role see on their dashboard: the owner's own name for it, else the usual one. */
export function shownNameOf(rule: RoleRule, saved: SavedRolePerms): string {
  const custom = saved._names?.[rule.key]?.trim();
  return custom || rule.shownAs || rule.name;
}

/** A role's permissions: its defaults with the owner's changes on top (unknown names ignored). */
export function permsOf(rule: RoleRule, saved: SavedRolePerms): Perms {
  if (rule.fixed) return rule.defaults;
  const mine = saved[rule.key] ?? {};
  const known = Object.fromEntries(Object.entries(mine).filter(([k, v]) => (ALL_PERMS as string[]).includes(k) && typeof v === "boolean"));
  return { ...rule.defaults, ...known };
}
