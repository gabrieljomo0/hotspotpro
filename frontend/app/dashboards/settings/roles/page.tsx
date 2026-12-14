"use client";

// Settings → Roles: switch what each system-user role may do. Saved as "rolePermissions" and enforced by
// the server on every action (backend/src/server/staff.ts). Who has which role is set on System users.

import { useState } from "react";
import Link from "next/link";
import { RotateCcw, ShieldCheck, UserCog } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { usePersistedState } from "@/components/dashboard/context/usePersistedState";
import { PERM_LIST, ROLE_RULES, permsOf, roleRuleOf, type Perms, type RoleRule, type SavedRolePerms } from "@/components/dashboard/settings/roleRules";
import { Switch } from "@/components/dashboard/settings/SettingsFormControls";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";

export default function RolesPage() {
  const { systemUsers, showToast } = useDashboard();
  const [saved, setSaved] = usePersistedState<SavedRolePerms>("rolePermissions", {});
  const holders = (key: string) => systemUsers.filter((u) => !u.isOwner && roleRuleOf(u.accessRoleKey).key === key);

  function save(rule: RoleRule, perms: Perms) {
    setSaved((current) => ({ ...current, [rule.key]: perms }));
    showToast(`${rule.name}: permissions saved. Everyone with this role has them now.`);
  }

  return (
    <section className="w-full">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-3xl font-bold tracking-tight md:text-4xl">
            <ShieldCheck size={28} /> Roles
            <InfoTip label="About roles">
              Every system user has one role. Switch what each role may do and press Save; the server checks it on every action. Apart from
              Administrator, a user only works on the sites and routers you give them. To give someone a different role, edit them on System users.
            </InfoTip>
          </h2>
          <p className="mt-1 text-sm text-muted">Switch on what each role may do, then press Save.</p>
        </div>
        <Link
          href="/dashboards/settings/users"
          className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover"
        >
          <UserCog size={16} /> Change someone&apos;s role
        </Link>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {ROLE_RULES.map((rule) => (
          <RoleCard key={rule.key} rule={rule} perms={permsOf(rule, saved)} people={holders(rule.key).map((u) => u.name)} onSave={(p) => save(rule, p)} />
        ))}
      </div>
    </section>
  );
}

function RoleCard({ rule, perms, people, onSave }: { rule: RoleRule; perms: Perms; people: string[]; onSave: (p: Perms) => void }) {
  const [draft, setDraft] = useState<Perms | null>(null);
  const shown = draft ?? perms;
  const dirty = !!draft && (Object.keys(draft) as (keyof Perms)[]).some((k) => draft[k] !== perms[k]);
  const isDefault = (Object.keys(rule.defaults) as (keyof Perms)[]).every((k) => shown[k] === rule.defaults[k]);

  return (
    <article data-testid={`role-${rule.key}`} className="flex flex-col rounded-2xl border border-line bg-surface p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-ink">{rule.name}</h3>
          <p className="text-sm text-muted">
            {rule.summary}
            {rule.shownAs && ` They see themselves as "${rule.shownAs}".`}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-soft px-2.5 py-1 text-xs font-bold text-ink-2">
          {people.length} {people.length === 1 ? "user" : "users"}
        </span>
      </div>

      <ul className="mt-4 flex-1 divide-y divide-line rounded-xl border border-line">
        {PERM_LIST.map((perm) => (
          <li key={perm.key} className="flex items-center justify-between gap-3 px-3 py-2.5">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              {perm.label}
              <InfoTip label={`About: ${perm.label}`}>{perm.tip}</InfoTip>
            </span>
            <Switch
              label={`${rule.name}: ${perm.label}`}
              on={shown[perm.key]}
              disabled={rule.fixed}
              onChange={() => setDraft({ ...shown, [perm.key]: !shown[perm.key] })}
            />
          </li>
        ))}
      </ul>

      <p className="mt-3 text-xs text-muted">{people.length ? people.join(", ") : "Nobody has this role yet."}</p>

      {!rule.fixed && (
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
