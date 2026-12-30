"use client";

// What the super admin can do for one person: used in the People list and for the agents under a business.

import { Building2, Pause, Play, Trash2 } from "lucide-react";

import { MenuGroup, MenuItem } from "@/components/dashboard/shared/ActionMenu";
import { askConfirm, makeConfirmCode } from "@/components/dashboard/shared/askConfirm";
import { openDashboard } from "../openDashboard";
import { ContactItems, RowMenu } from "../RowMenu";
import { api } from "../ui";

export type Kind = "owner" | "super admin" | "staff" | "agent" | "installer";
export type PersonRow = {
  id: string; tenantId: string; business: string; kind: Kind; name: string; email: string; phone: string; status: string;
  joinedAt: string | null; lastLoginAt?: string | null; invitedAt: string | null; certified?: boolean; contact: boolean; waiting: string[];
  agentId?: string; routers?: string[];
};
export type PeopleData = { people: PersonRow[]; groups: Record<"owner" | "agent" | "installer", boolean> };
export type Say = (m: { ok: boolean; text: string } | null) => void;

/** An agent's own portal, or the business of anybody else. */
export const openPerson = (p: PersonRow) => openDashboard(p.tenantId, p.agentId ? `/agent-portal/${encodeURIComponent(p.agentId)}` : "/dashboards");

export function PersonMenu({ person: p, say, reload, onDeleteBusiness, inBusiness }: { person: PersonRow; say: Say; reload: () => unknown; onDeleteBusiness?: () => void; inBusiness?: boolean }) {
  async function act(action: "suspend" | "activate" | "delete", ask: string, button: string, done: string) {
    if (!(await askConfirm(ask, button, action === "delete" ? { code: makeConfirmCode() } : action === "activate" ? { calm: true } : undefined))) return;
    try {
      await api("/api/super/people", { method: "POST", body: JSON.stringify({ tenantId: p.tenantId, agentId: p.agentId, action }) });
      say({ ok: true, text: done });
      await reload();
    } catch (e) {
      say({ ok: false, text: (e as Error).message });
    }
  }
  return (
    <RowMenu label={`Actions for ${p.name || p.email}`} testId="person-menu">
      <MenuGroup>
        {p.tenantId && !inBusiness && <MenuItem icon={Building2} href={`/super-admin/businesses/${p.tenantId}`}>See the business</MenuItem>}
        <ContactItems phone={p.phone} email={p.email} />
      </MenuGroup>
      {p.agentId && (
        <MenuGroup>
          {/^(suspended|deactivated)$/i.test(p.status)
            ? <MenuItem icon={Play} tone="green" testId="agent-activate" onClick={() => void act("activate", `Let ${p.name} sign in and sell for ${p.business} again?`, "Switch on", `${p.name} is switched on again.`)}>Switch agent on</MenuItem>
            : /^active$/i.test(p.status) && <MenuItem icon={Pause} tone="amber" testId="agent-suspend" onClick={() => void act("suspend", `Suspend ${p.name}, an agent of ${p.business}? They cannot sign in or sell until you switch them on again.`, "Suspend", `${p.name} is suspended.`)}>Suspend agent</MenuItem>}
          <MenuItem icon={Trash2} tone="red" testId="agent-delete" onClick={() => void act("delete", `Delete ${p.name}, an agent of ${p.business}? Only this agent goes: the business and what they sold stay. This cannot be undone.`, "Delete agent", `${p.name} is deleted. ${p.business} is not touched.`)}>Delete agent</MenuItem>
        </MenuGroup>
      )}
      {p.kind === "owner" && onDeleteBusiness && (
        <MenuGroup><MenuItem icon={Trash2} tone="red" testId="owner-delete" onClick={onDeleteBusiness}>Delete business account</MenuItem></MenuGroup>
      )}
    </RowMenu>
  );
}
