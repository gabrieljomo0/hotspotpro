// Super admin -> Businesses -> People: everyone with a login, each person once, with their number, when they
// joined and whether they had their WhatsApp group invitation. Also what the super admin does to an agent.

import { listInstallerApps } from "./certifiedInstallers";
import { contactBook, inviteLinks, type ContactKind } from "./groupInvites";
import { addAudit, getState, getTenant, setState, withTenant } from "./store";
import { peopleAcrossPlatform } from "./superStats";

type Base = ReturnType<typeof peopleAcrossPlatform>[number];
export type PersonRow = Omit<Base, "contactId" | "joinedAt"> & {
  id: string; phone: string; joinedAt: string | null; invitedAt: string | null;
  /** An owner who is also a certified installer. */
  certified?: boolean;
  /** Their account is finished, so they are in the numbers and emails to copy. */
  contact: boolean;
  /** Group invitations still to be texted (contact ids). */
  waiting: string[];
};

export function peopleList(): PersonRow[] {
  const links = inviteLinks();
  const book = new Map(contactBook().map((c) => [c.id, c]));
  const waits = (c?: { id: string; kind: ContactKind; phone: string; invitedAt: string | null }) => (c && c.phone && !c.invitedAt && links[c.kind] ? [c.id] : []);
  const rows: PersonRow[] = peopleAcrossPlatform().map(({ contactId, ...p }) => {
    const c = book.get(contactId);
    return { ...p, id: contactId, phone: c?.phone || p.phone || "", joinedAt: c?.joinedAt ?? p.joinedAt ?? null, invitedAt: c?.invitedAt ?? null, contact: !!c, waiting: waits(c) };
  });
  // Certified installers sign up as a business first: the same person, not a second line.
  for (const app of listInstallerApps()) {
    const c = book.get(app.id);
    if (!c) continue;
    const owner = c.tenantId ? rows.find((r) => r.tenantId === c.tenantId && (r.kind === "owner" || r.kind === "super admin")) : undefined;
    if (owner) {
      owner.certified = true;
      owner.waiting.push(...waits(c));
    } else rows.push({ id: c.id, tenantId: "", business: c.business, kind: "installer", name: c.name, email: c.email, phone: c.phone, status: "Active", joinedAt: c.joinedAt, invitedAt: c.invitedAt, contact: true, waiting: waits(c) });
  }
  return rows.sort((a, b) => (b.joinedAt ?? "").localeCompare(a.joinedAt ?? ""));
}

export const AGENT_ACTIONS = ["suspend", "activate", "delete"] as const;
export type AgentAction = (typeof AGENT_ACTIONS)[number];

/** Switch an agent off or on, or delete them. What they sold stays with the business. Returns a problem, or null. */
export function actOnAgent(tenantId: string, agentId: string, action: AgentAction, by: string): string | null {
  const tenant = getTenant(tenantId);
  if (!tenant) return "This business no longer exists. Refresh the page.";
  return withTenant(tenantId, () => {
    const all = getState("agents")?.value;
    const list = (Array.isArray(all) ? all : []) as { id?: string; name?: string; status?: string; isDefault?: boolean }[];
    const agent = list.find((a) => a?.id === agentId);
    if (!agent) return "This agent no longer exists. Refresh the page.";
    if (agent.isDefault) return "This is the owner's own profile. It cannot be switched off or deleted.";
    if (action === "delete") {
      setState("agents", list.filter((a) => a?.id !== agentId), "super");
      const files = getState("applicationFiles")?.value as Record<string, unknown> | undefined;
      if (files && agentId in files) setState("applicationFiles", Object.fromEntries(Object.entries(files).filter(([id]) => id !== agentId)), "super");
    } else setState("agents", list.map((a) => (a?.id === agentId ? { ...a, status: action === "suspend" ? "Suspended" : "Active" } : a)), "super");
    const did = { suspend: "suspended", activate: "switched on", delete: "deleted" }[action];
    addAudit({ type: "agent", text: `${by} ${did} the agent "${agent.name ?? ""}" of "${tenant.name}"`, tenantId, actor: by });
    return null;
  });
}
