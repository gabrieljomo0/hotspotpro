// Super admin -> Activity: everything done on the platform in one list, and who did it.
//   business  the owner, their system users and installers (their dashboard's own activity log, and the platform's log)
//   agent     agents of any business
//   super     the super admin, also while viewing a business
//   other     customers, website visitors and things the system does by itself

import { addAudit, listAccounts, listAudit, listTenants, tenantData, type Actor, type AuditEntry } from "./store";
import type { AgentActivity } from "./agentActivity";

export type ActivityGroup = "business" | "agent" | "super" | "other";
export const ACTIVITY_GROUPS: ActivityGroup[] = ["business", "agent", "super", "other"];
export type Activity = { id: string; at: string; group: ActivityGroup; type: string; text: string; who: string; tenantId: string | null; business: string | null; ip: string | null };

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const list = (tenantId: string, key: string): Row[] => {
  const v = tenantData(tenantId)?.state?.[key]?.value;
  return Array.isArray(v) ? (v as Row[]).filter(Boolean) : [];
};

/** When a dashboard entry was made: its id carries the exact time, its own text only the minute. */
function timeOf(row: Row): number {
  const ms = Number(/^log-(\d{12,})-/.exec(str(row.id))?.[1]);
  return ms || Date.parse(str(row.timestamp)) || 0;
}

/** The same thing noted by the agent's screen and by the server: the screen's words are kept. */
const SAME: Record<string, string> = { Vouchers: "Voucher", "Voucher batches": "Voucher", Customers: "User", Packages: "Package", Routers: "Router", "Access points": "Router" };
const TWICE_MS = 10_000;

const NOT_PEOPLE = new Set(["", "system", "shop", "isp", "paystack", "hubtel", "website"]);

export function collectActivity(opts: { from?: number; to?: number; tenantId?: string; clients?: boolean } = {}): Activity[] {
  const from = opts.from ?? 0;
  const to = opts.to ?? Number.MAX_SAFE_INTEGER;
  const inTime = (ms: number) => ms >= from && ms < to;
  const accounts = listAccounts();
  const supers = accounts.filter((a) => a.role === "superadmin");
  const superNames = new Set(supers.flatMap((a) => [a.email, a.phone]).filter(Boolean).map((x) => str(x).toLowerCase()));
  const accountOf = new Map(accounts.flatMap((a) => [a.email, a.phone].filter(Boolean).map((x) => [str(x).toLowerCase(), a] as const)));
  // clients: only the businesses installers built for people.
  const tenants = listTenants().filter((t) => !opts.clients || t.installerId);
  const nameOfTenant = new Map(tenants.map((t) => [t.id, t.name]));
  const out: Activity[] = [];
  const agentSignIns = new Map<string, number[]>();
  // The platform's log knows people by email: show their name.
  const peopleOf = new Map<string, Map<string, string>>();
  const nameIn = (tenantId: string | null, email: string) => {
    if (!tenantId) return "";
    let people = peopleOf.get(tenantId);
    if (!people) peopleOf.set(tenantId, (people = new Map([...list(tenantId, "systemUsers"), ...list(tenantId, "agents")].map((p) => [str(p.email).toLowerCase(), str(p.name)]))));
    return people.get(email) ?? "";
  };

  // 1) The platform's own log: sign-ins, settings, payments, what the super admin did.
  for (const e of listAudit(Number.MAX_SAFE_INTEGER)) {
    const at = Date.parse(e.at);
    if (e.type === "sign-in" && e.tenantId && /as agent$/.test(e.text)) agentSignIns.set(e.tenantId, [...(agentSignIns.get(e.tenantId) ?? []), at]);
    if (!inTime(at)) continue;
    const actor = str(e.actor).toLowerCase();
    const account = accountOf.get(actor);
    const tenantId = e.tenantId ?? (account && account.role !== "superadmin" ? account.tenantId : null) ?? null;
    if ((opts.tenantId && tenantId !== opts.tenantId) || (opts.clients && !nameOfTenant.has(tenantId ?? ""))) continue;
    const group = groupOf(e, actor, superNames, !!account || !!tenantId);
    out.push({
      id: e.id, at: e.at, group, type: e.type, text: e.text, tenantId, ip: e.ip ?? null,
      who: group === "super" ? "Super admin" : NOT_PEOPLE.has(actor) ? "System" : account?.name || nameIn(tenantId, actor) || str(e.actor),
      business: tenantId ? nameOfTenant.get(tenantId) ?? null : null,
    });
  }

  // 2) Each business's dashboard, and what the server noted about its agents.
  for (const t of tenants) {
    if (opts.tenantId && t.id !== opts.tenantId) continue;
    const owner = accounts.find((a) => a.id === t.ownerAccountId);
    const agents = new Map(list(t.id, "agents").map((a) => [str(a.id), str(a.name)]));
    const staff = new Map(list(t.id, "systemUsers").map((u) => [str(u.id), str(u.name)]));
    const said = new Map<string, number[]>(); // agent|category -> when their own screen noted something
    for (const row of list(t.id, "activityLog")) {
      const at = timeOf(row);
      const by = str(row.by);
      const agentId = by.startsWith("agent:") ? by.slice(6) : "";
      if (agentId) {
        const k = `${agentId}|${str(row.category)}`;
        said.set(k, [...(said.get(k) ?? []), at]);
      }
      if (!inTime(at)) continue;
      const login = by === "system" && /logged in successfully/.test(str(row.message));
      const isSuper = by === "super" || (owner?.role === "superadmin" && !agentId && !by.startsWith("staff:") && by !== "system");
      out.push({
        id: `${t.id}:${str(row.id)}`, at: new Date(at).toISOString(), type: str(row.category) || "Settings", text: str(row.message), tenantId: t.id, business: t.name, ip: null,
        group: isSuper ? "super" : agentId ? "agent" : by === "system" ? "other" : "business",
        who: isSuper ? "Super admin" : agentId ? agents.get(agentId) || "Agent" : login ? "Customer" : by === "system" ? "System" : by === "installer" ? "Installer" : by.startsWith("staff:") ? staff.get(by.slice(6)) || "System user" : owner?.name || "Owner",
      });
    }
    const near = (times: number[] | undefined, at: number) => !!times?.some((x) => Math.abs(x - at) < TWICE_MS);
    for (const row of list(t.id, "agentActivity") as unknown as AgentActivity[]) {
      if (!inTime(row.at)) continue;
      if (row.area === "Sign-in" ? near(agentSignIns.get(t.id), row.at) : SAME[row.area] && near(said.get(`${row.agentId}|${SAME[row.area]}`), row.at)) continue;
      out.push({ id: `${t.id}:${row.id}`, at: new Date(row.at).toISOString(), group: "agent", type: row.area, text: row.text, who: agents.get(row.agentId) || "Agent", tenantId: t.id, business: t.name, ip: null });
    }
  }
  return out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

function groupOf(e: AuditEntry, actor: string, superNames: Set<string>, known: boolean): ActivityGroup {
  if (NOT_PEOPLE.has(actor)) return "other";
  if (superNames.has(actor)) return "super";
  if (e.who) return e.who;
  if (e.type === "sign-in") return /as agent$/.test(e.text) ? "agent" : "business";
  if (e.type === "agent-application" || e.type === "agent-vouchers") return "agent";
  if (e.type === "learner") return "other";
  return known ? "business" : "other";
}

/** One page of the list, with how many there are in each group for the same dates, business and search. */
export function activityPage(opts: { from?: number; to?: number; tenantId?: string; clients?: boolean; group?: string; q?: string; limit?: number }) {
  const q = (opts.q ?? "").trim().toLowerCase();
  const found = collectActivity(opts).filter((e) => !q || `${e.text} ${e.who} ${e.business ?? ""} ${e.type.replace(/-/g, " ")}`.toLowerCase().includes(q));
  const counts = { all: found.length, business: 0, agent: 0, super: 0, other: 0 };
  for (const e of found) counts[e.group] += 1;
  const shown = ACTIVITY_GROUPS.includes(opts.group as ActivityGroup) ? found.filter((e) => e.group === opts.group) : found;
  return { entries: shown.slice(0, opts.limit ?? 100), total: shown.length, counts, businesses: listTenants().filter((t) => !opts.clients || t.installerId).map((t) => ({ id: t.id, name: t.name })) };
}

// ---- actions nothing else writes down ----------------------------------------------------

/** Pages anyone can use: a cookie that happens to be there does not make it that person's work. */
const PUBLIC = /^\/api\/(auth\/(login|register|forgot)|portal|provision|shop|plan|webhooks|agent-apply|learn|installers|subscribe)(\/|$)/;

type Note = [method: string, path: RegExp, type: string, say: (body: Row) => string | null];
const count = (v: unknown) => (Array.isArray(v) ? v.length : 1);
const NOTES: Note[] = [
  ["POST", /^\/api\/super\/support$/, "support", () => "Answered a help ticket"],
  ["PATCH", /^\/api\/super\/support$/, "support", (b) => (b.status === "closed" ? "Closed a help ticket" : b.status === "open" ? "Opened a help ticket again" : null)],
  ["POST", /^\/api\/support$/, "support", (b) => (b.ticketId ? "Replied on a help ticket" : "Asked HotspotPro for help")],
  ["PATCH", /^\/api\/support$/, "support", (b) => (b.status === "closed" ? "Closed a help ticket" : b.status === "open" ? "Opened a help ticket again" : null)],
  ["POST", /^\/api\/auth\/password$/, "password", () => "Changed their password"],
  ["POST", /^\/api\/auth\/logout$/, "sign-out", () => "Signed out"],
  ["PUT", /^\/api\/billing$/, "billing", () => "Changed how the business pays HotspotPro"],
  ["POST", /^\/api\/billing\/(pay|momo)$/, "billing", () => "Started a payment to HotspotPro"],
  ["PUT", /^\/api\/community$/, "settings", () => "Saved the agents' WhatsApp group link"],
  ["POST", /^\/api\/customers\/action$/, "Voucher", (b) => (b.action === "move" ? `${b.stop === true ? "Stopped" : "Allowed"} another phone for voucher ${str(b.code).slice(0, 40)}` : null)],
  ["POST", /^\/api\/greetings$/, "greetings", (b) => (b.action === "send" ? "Sent a wish to customers" : "Changed the customer wishes")],
  ["POST", /^\/api\/owner-texts$/, "settings", (b) => `Turned a text to the owner ${b.on ? "on" : "off"}`],
  ["PUT", /^\/api\/running-out$/, "settings", () => "Changed the running-out notices"],
  ["POST", /^\/api\/payouts$/, "payout", (b) => `Asked to send ${(Number(b.amount) || 0).toFixed(2)} to an agent by Mobile Money`],
  ["POST", /^\/api\/sites\/delete$/, "Router", () => "Deleted a site"],
  ["POST", /^\/api\/sms$/, "sms", () => "Sent a test SMS"],
  ["POST", /^\/api\/sms\/agent$/, "sms", () => "Sent an SMS to a customer"],
  ["POST", /^\/api\/chat$/, "chat", (b) => (Array.isArray(b.agentIds) ? `Sent a message to ${count(b.agentIds)} agent(s)` : "Sent a chat message")],
  ["POST", /^\/api\/reports\/agent-summary$/, "sms", () => "Sent an agent a sales summary or message"],
  ["POST", /^\/api\/vouchers\/unused$/, "Voucher", (b) => (b.action === "delete" ? "Deleted the vouchers not used for 3 months" : "Kept the vouchers not used for 3 months")],
  ["DELETE", /^\/api\/state$/, "log-cleared", () => "Started over: deleted all the saved data of the business"],
];

/** Who is making this request, for the log (null on public pages). */
export function actorOf(session: { sub: string; role: string; email?: string; sup?: boolean; st?: boolean } | null | undefined, path: string): Actor | null {
  if (!session || PUBLIC.test(path)) return null;
  return { who: session.sup ? "super" : session.role === "agent" && !session.st ? "agent" : "business", by: session.email ?? "", noted: false };
}

/** After a request that worked: write down what was done, when the route itself wrote nothing. */
export function noteAction(actor: Actor, method: string, path: string, body: unknown, tenantId: string | null) {
  if (actor.noted || method === "GET" || method === "HEAD") return;
  const note = NOTES.find((n) => n[0] === method && n[1].test(path));
  const text = note?.[3]((body && typeof body === "object" ? body : {}) as Row);
  if (note && text) addAudit({ type: note[2], text, actor: actor.by, who: actor.who, tenantId });
}
