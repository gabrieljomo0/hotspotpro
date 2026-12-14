"use client";

// Settings → Roles: pick a role, switch what it may do, Save. Saved as "rolePermissions" and enforced by
// the server on every action (backend/src/server/staff.ts). Who has which role is set on System users.

import { useState } from "react";
import Link from "next/link";
import { RotateCcw, ShieldCheck, UserCog } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { usePersistedState } from "@/components/dashboard/context/usePersistedState";
import { ALL_PERMS, PERM_GROUPS, ROLE_RULES, permsOf, roleRuleOf, type Perms, type SavedRolePerms } from "@/components/dashboard/settings/roleRules";
import { Switch } from "@/components/dashboard/settings/SettingsFormControls";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";

export default function RolesPage() {
  const { systemUsers, showToast } = useDashboard();
  const [saved, setSaved] = usePersistedState<SavedRolePerms>("rolePermissions", {});
  const [roleKey, setRoleKey] = useState(ROLE_RULES[1].key);
  const [drafts, setDrafts] = useState<Record<string, Perms>>({});

  const rule = ROLE_RULES.find((r) => r.key === roleKey) ?? ROLE_RULES[0];
  const stored = permsOf(rule, saved);
  const shown = drafts[rule.key] ?? stored;
  const dirty = !!drafts[rule.key] && ALL_PERMS.some((k) => shown[k] !== stored[k]);
  const isDefault = ALL_PERMS.every((k) => shown[k] === rule.defaults[k]);
  const holders = (key: string) => systemUsers.filter((u) => !u.isOwner && roleRuleOf(u.accessRoleKey).key === key);
  const people = holders(rule.key);
  const count = (perms: Perms) => ALL_PERMS.filter((k) => perms[k]).length;

  const setDraft = (perms: Perms | null) =>
    setDrafts((current) => {
      const next = { ...current };
      if (perms) next[rule.key] = perms;
      else delete next[rule.key];
      return next;
    });

  function save() {
    setSaved((current) => ({ ...current, [rule.key]: shown }));
    setDraft(null);
    showToast(`${rule.name}: saved. Everyone with this role has these permissions now.`);
  }

  return (
    <section className="w-full">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-3xl font-bold tracking-tight md:text-4xl">
            <ShieldCheck size={28} /> Roles
            <InfoTip label="About roles">
              Every system user has one role. Pick a role, switch what it may do and press Save; the server checks it on every action. Apart from
              Administrator, a user only works on the sites and routers you give them. Router work and the payment gateway are only on for
              Administrator and Technician unless you switch them on.
            </InfoTip>
          </h2>
          <p className="mt-1 text-sm text-muted">Pick a role, switch what it may do, then press Save.</p>
        </div>
        <Link
          href="/dashboards/settings/users"
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-bold text-ink-2 hover:bg-soft"
        >
          <UserCog size={16} /> Give someone a role
        </Link>
      </div>

      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Role">
        {ROLE_RULES.map((r) => {
          const on = r.key === rule.key;
          return (
            <button
              key={r.key}
              type="button"
              role="tab"
              aria-selected={on}
              data-testid={`role-tab-${r.key}`}
              onClick={() => setRoleKey(r.key)}
              className={`relative rounded-xl border-2 px-4 py-2.5 text-left transition ${on ? "border-primary bg-soft" : "border-line bg-surface hover:bg-soft"}`}
            >
              {drafts[r.key] && <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-amber-500" title="Not saved yet" />}
              <span className="block text-sm font-bold text-ink">{r.name}</span>
              <span className="block text-xs text-muted">
                {count(drafts[r.key] ?? permsOf(r, saved))} of {ALL_PERMS.length} on · {holders(r.key).length} {holders(r.key).length === 1 ? "user" : "users"}
              </span>
            </button>
          );
        })}
      </div>

      <article className="rounded-2xl border border-line bg-surface p-5 shadow-sm md:p-6" data-testid={`role-${rule.key}`}>
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
          <div>
            <h3 className="text-xl font-bold text-ink">{rule.name}</h3>
            <p className="text-sm text-muted">
              {rule.summary}
              {rule.shownAs && ` They see themselves as "${rule.shownAs}".`}
            </p>
            <p className="mt-1 text-xs text-muted">{people.length ? `Has this role: ${people.map((u) => u.name).join(", ")}` : "Nobody has this role yet."}</p>
          </div>
          {!rule.fixed && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isDefault}
                onClick={() => setDraft({ ...rule.defaults })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-bold text-ink-2 hover:bg-soft disabled:opacity-40"
              >
                <RotateCcw size={13} /> Back to default
              </button>
              {dirty && (
                <>
                  <button type="button" onClick={() => setDraft(null)} className="rounded-lg border border-line px-3 py-2 text-xs font-bold text-ink-2 hover:bg-soft">
                    Cancel
                  </button>
                  <button
                    type="button"
                    data-testid={`role-save-${rule.key}`}
                    onClick={save}
                    className="rounded-lg bg-primary px-4 py-2 text-xs font-bold text-on-primary hover:bg-primary-hover"
                  >
                    Save
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          {PERM_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">{group.label}</p>
              <ul className="divide-y divide-line rounded-xl border border-line">
                {group.perms.map((perm) => (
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
            </div>
          ))}
        </div>
      </article>
    </section>
  );
}
