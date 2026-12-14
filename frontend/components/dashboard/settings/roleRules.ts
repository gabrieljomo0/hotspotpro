// System-user roles and what each may do. The owner switches each permission on or off per role under
// Settings → Roles (saved as "rolePermissions"); the server enforces them (backend/src/server/staff.ts,
// which has the same defaults: change one, change the other). Administrator always has everything.
// Every role except Administrator only works on the sites and routers given to that user.

export type Perm = "routers" | "sales" | "vouchers" | "money" | "customers" | "settings" | "users";
export type Perms = Record<Perm, boolean>;

export const PERM_LIST: { key: Perm; label: string; tip: string }[] = [
  { key: "routers", label: "Routers & sites", tip: "Configuration: add, remove and set up routers and sites, and run router commands." },
  { key: "sales", label: "Packages & agents", tip: "Create and change packages and agents, and send packages and vouchers to routers." },
  { key: "vouchers", label: "Vouchers", tip: "Make, sell, look up and delete vouchers." },
  { key: "money", label: "Revenue & payments", tip: "See revenue, payments and reports." },
  { key: "customers", label: "Help customers", tip: "Disconnect, block and unblock people on the WiFi." },
  { key: "settings", label: "Business settings", tip: "Settings: business details, payments, SMS, alerts and the rest." },
  { key: "users", label: "System users & roles", tip: "Add and remove system users, and change these permissions." },
];

const p = (...on: Perm[]): Perms => Object.fromEntries(PERM_LIST.map(({ key }) => [key, on.includes(key)])) as Perms;

export type RoleRule = { key: string; name: string; summary: string; shownAs?: string; defaults: Perms; fixed?: boolean };

export const ROLE_RULES: RoleRule[] = [
  { key: "administrator", name: "Administrator", summary: "Everything, on every site and router. Can't be limited.", defaults: p(...PERM_LIST.map((x) => x.key)), fixed: true },
  { key: "manager", name: "Manager", summary: "Runs their sites day to day.", defaults: p("routers", "sales", "vouchers", "money", "customers") },
  { key: "client", name: "Client", summary: "Runs the WiFi business at their sites.", shownAs: "Admin", defaults: p("sales", "vouchers", "money", "customers") },
  { key: "technician", name: "Technician", summary: "Sets up and looks after routers.", defaults: p("routers", "customers") },
  { key: "financial", name: "Financial", summary: "Handles selling and money.", defaults: p("sales", "vouchers", "money") },
  { key: "customer-support", name: "Customer Support", summary: "Helps customers.", defaults: p("vouchers", "customers") },
];

const ALIASES: Record<string, string> = { "network-technician": "technician", "finance-sales": "financial", employee: "manager" };

/** The rule for a stored role key (old names included; anything unknown gets the least, like the server). */
export function roleRuleOf(key: string | null | undefined): RoleRule {
  const k = ALIASES[String(key ?? "")] ?? String(key ?? "");
  return ROLE_RULES.find((r) => r.key === k) ?? ROLE_RULES[ROLE_RULES.length - 1];
}

export type SavedRolePerms = Record<string, Partial<Perms> | undefined>;

/** A role's permissions: its defaults with the owner's changes on top. */
export function permsOf(rule: RoleRule, saved: SavedRolePerms): Perms {
  return rule.fixed ? rule.defaults : { ...rule.defaults, ...(saved[rule.key] ?? {}) };
}
