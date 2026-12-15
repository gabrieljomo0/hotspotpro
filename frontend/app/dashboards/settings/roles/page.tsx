"use client";

// Settings → Roles: one card per role with its permission switches inside, Save per card. Saved as
// "rolePermissions" and enforced by the server on every action (backend/src/server/staff.ts).
// Who has which role is set on System users.

import { useState } from "react";
import Link from "next/link";
import { RotateCcw, ShieldCheck, UserCog } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { usePersistedState } from "@/components/dashboard/context/usePersistedState";
import { ALL_PERMS, PERM_GROUPS, ROLE_RULES, permsOf, roleRuleOf, shownNameOf, type Perms, type RoleRule, type SavedRolePerms } from "@/components/dashboard/settings/roleRules";
import { Switch } from "@/components/dashboard/settings/SettingsFormControls";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { useMe } from "@/components/dashboard/shared/useMe";

export default function RolesPage() {
  const { systemUsers, showToast } = useDashboard();
  const [saved, setSaved] = usePersistedState<SavedRolePerms>("rolePermissions", {});
  // Only the owner or an Administrator changes what roles may do (the server refuses anyone else).
  const me = useMe();
  const readOnly = !!me?.staff && me.staff.role !== "administrator";
  const holders = (key: string) => systemUsers.filter((u) => !u.isOwner && roleRuleOf(u.accessRoleKey).key === key);

  function rename(rule: RoleRule, name: string) {
    const clean = name.trim().slice(0, 40);
    setSaved((current) => {
      const names = { ...(current._names ?? {}) };
      if (!clean || clean === (rule.shownAs ?? rule.name)) delete names[rule.key];
      else names[rule.key] = clean;
      return { ...current, _names: names } as SavedRolePerms;
    });
    showToast(`${rule.name}: people with this role now see "${clean || rule.shownAs || rule.name}". What they may do is unchanged.`);
  }

  function save(rule: RoleRule, perms: Perms) {
    setSaved((current) => ({ ...current, [rule.key]: perms }));
    showToast(`${rule.name}: saved. Everyone with this role has these permissions now.`);
  }

  return (
    <section className="w-full">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-3xl font-bold tracking-tight md:text-4xl">
            <ShieldCheck size={28} /> Roles
            <InfoTip label="About roles">
              Every system user has one role. Switch what each role may do and press Save on its card; the server checks it on every action. Apart
              from Administrator, a user only works on the sites and routers you give them. Router work and the payment gateway are only on for
              Administrator and Technician unless you switch them on.
            </InfoTip>
          </h2>
          <p className="mt-1 text-sm text-muted">
            {readOnly ? "What each role may do. Only the business owner or an Administrator can change this." : "Switch on what each role may do, then press Save on its card."}
          </p>
        </div>
        <Link
          href="/dashboards/settings/users"
          className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover"
        >
          <UserCog size={16} /> Give someone a role
        </Link>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {ROLE_RULES.map((rule) => (
          <RoleCard key={rule.key} rule={rule} shownName={shownNameOf(rule, saved)} onRename={(n) => rename(rule, n)} perms={permsOf(rule, saved)} people={holders(rule.key).map((u) => u.name)} onSave={(p) => save(rule, p)} readOnly={readOnly} />
        ))}
      </div>
    </section>
  );
}

function RoleCard({ rule, shownName, onRename, perms, people, onSave, readOnly }: { rule: RoleRule; shownName: string; onRename: (name: string) => void; perms: Perms; people: string[]; onSave: (p: Perms) => void; readOnly?: boolean }) {
  const [draft, setDraft] = useState<Perms | null>(null);
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const nameShown = nameDraft ?? shownName;
  const nameDirty = nameDraft !== null && nameDraft.trim() !== shownName;
  const shown = draft ?? perms;
  const dirty = !!draft && ALL_PERMS.some((k) => draft[k] !== perms[k]);
  const isDefault = ALL_PERMS.every((k) => shown[k] === rule.defaults[k]);
  const on = ALL_PERMS.filter((k) => shown[k]).length;

  return (
    <article data-testid={`role-${rule.key}`} className="flex flex-col rounded-2xl border border-line bg-surface p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-ink">{rule.name}</h3>
          <p className="text-sm text-muted">{rule.summary}</p>
        </div>
        <span className="shrink-0 rounded-full bg-soft px-2.5 py-1 text-xs font-bold text-ink-2">
          {on}/{ALL_PERMS.length} on
        </span>
      </div>

      <div className="mt-3 rounded-xl bg-soft px-3 py-2.5">
        <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-muted" htmlFor={`role-name-${rule.key}`}>
          Shown on their dashboard as
          <InfoTip label="About the shown name">
            The role name people with this role see at the top of their dashboard. Change it to whatever suits your business (for example &quot;Admin&quot; or &quot;Financial Advisor&quot;). Only the name changes: what they may do stays exactly as switched on below.
          </InfoTip>
        </label>
        <div className="mt-1.5 flex gap-2">
          <input
            id={`role-name-${rule.key}`}
            value={nameShown}
            maxLength={40}
            disabled={readOnly}
            onChange={(e) => setNameDraft(e.target.value)}
            className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-sm font-semibold text-ink outline-none focus:border-primary disabled:opacity-70"
            data-testid={`role-name-${rule.key}`}
          />
          {nameDirty && !readOnly && (
            <button
              type="button"
              onClick={() => {
                onRename(nameDraft ?? "");
                setNameDraft(null);
              }}
              className="rounded-lg bg-primary px-3 text-xs font-bold text-on-primary hover:bg-primary-hover"
              data-testid={`role-name-save-${rule.key}`}
            >
              Save name
            </button>
          )}
        </div>
      </div>

      <div className="mt-4 flex-1 space-y-3">
        {PERM_GROUPS.map((group) => (
          <div key={group.label}>
            <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-muted">{group.label}</p>
            <ul className="divide-y divide-line rounded-xl border border-line">
              {group.perms.map((perm) => (
                <li key={perm.key} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                    {perm.label}
                    <InfoTip label={`About: ${perm.label}`}>{perm.tip}</InfoTip>
                  </span>
                  <Switch
                    label={`${rule.name}: ${perm.label}`}
                    on={shown[perm.key]}
                    disabled={rule.fixed || readOnly}
                    onChange={() => setDraft({ ...shown, [perm.key]: !shown[perm.key] })}
                  />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <p className="mt-3 text-xs text-muted">
        {people.length ? `${people.length} ${people.length === 1 ? "user" : "users"}: ${people.join(", ")}` : "Nobody has this role yet."}
      </p>

      {!rule.fixed && !readOnly && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          <button
            type="button"
            disabled={isDefault}
            onClick={() => setDraft({ ...rule.defaults })}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-muted hover:text-ink disabled:opacity-40"
          >
            <RotateCcw size={13} /> Back to default
          </button>
          {dirty && (
            <div className="flex gap-2">
              <button type="button" onClick={() => setDraft(null)} className="rounded-lg border border-line px-3 py-1.5 text-xs font-bold text-ink-2 hover:bg-soft">
                Cancel
              </button>
              <button
                type="button"
                data-testid={`role-save-${rule.key}`}
                onClick={() => {
                  onSave(shown);
                  setDraft(null);
                }}
                className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-on-primary hover:bg-primary-hover"
              >
                Save
              </button>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
