// What each system-user role really can and cannot do. This mirrors the rules the server enforces
// (backend/src/server/staff.ts): change one, change the other. Every role except Administrator only
// sees and works on the sites and routers given to that user.

export type RoleRule = { key: string; name: string; summary: string; can: string[]; cannot: string[] };

export const ROLE_RULES: RoleRule[] = [
  {
    key: "administrator",
    name: "Administrator",
    summary: "Everything, on every site and router.",
    can: ["All sites and routers", "System users", "Payments and SMS settings", "Sales, vouchers, agents", "Router set-up and commands"],
    cannot: ["Change your HotspotPro subscription", "Change the owner's password"],
  },
  {
    key: "manager",
    name: "Manager",
    summary: "Runs their sites day to day.",
    can: ["Packages, vouchers, agents", "Revenue and payments", "Router set-up and commands", "Active users"],
    cannot: ["System users", "Payments, SMS and business settings", "Sites they were not given"],
  },
  {
    key: "client",
    name: "Client",
    summary: "Owns the WiFi business at their sites.",
    can: ["Packages, vouchers, agents", "Revenue and payments", "Router set-up and commands", "Active users"],
    cannot: ["System users", "Payments, SMS and business settings", "Sites they were not given"],
  },
  {
    key: "technician",
    name: "Technician",
    summary: "Sets up and looks after routers.",
    can: ["Add and set up routers and sites", "Router commands", "See packages and vouchers"],
    cannot: ["Change packages, vouchers or agents", "Revenue and payments", "Settings and system users"],
  },
  {
    key: "financial",
    name: "Financial",
    summary: "Handles selling and money.",
    can: ["Packages, vouchers, agents", "Revenue and payments", "Send packages and vouchers to routers"],
    cannot: ["Router set-up and other commands", "Settings and system users"],
  },
  {
    key: "customer-support",
    name: "Customer Support",
    summary: "Helps customers.",
    can: ["Make and look up vouchers", "Disconnect, block and unblock users", "See routers and active users"],
    cannot: ["Revenue and payments", "Packages, agents and router set-up", "Settings and system users"],
  },
];

const ALIASES: Record<string, string> = { "network-technician": "technician", "finance-sales": "financial", employee: "manager" };

/** The rule for a stored role key (old names included; anything unknown gets the least, like the server). */
export function roleRuleOf(key: string | null | undefined): RoleRule {
  const k = ALIASES[String(key ?? "")] ?? String(key ?? "");
  return ROLE_RULES.find((r) => r.key === k) ?? ROLE_RULES[ROLE_RULES.length - 1];
}
