"use client";

// Settings → Roles: what each system-user role can and cannot do (the rules the server enforces, see
// roleRules.ts) and who has each role. A user's role, sites and routers are set on System users.

import Link from "next/link";
import { Check, ShieldCheck, UserCog, X } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { ROLE_RULES, roleRuleOf } from "@/components/dashboard/settings/roleRules";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";

export default function RolesPage() {
  const { systemUsers } = useDashboard();
  const holders = (key: string) => systemUsers.filter((u) => !u.isOwner && roleRuleOf(u.accessRoleKey).key === key);

  return (
    <section className="w-full">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-3xl font-bold tracking-tight md:text-4xl">
            <ShieldCheck size={28} /> Roles
            <InfoTip label="About roles">
              Every system user has one role. Apart from Administrator, a user only sees and works on the sites and routers you give them. The
              business owner can always do everything. To change someone&apos;s role, sites or routers, edit them on System users.
            </InfoTip>
          </h2>
          <p className="mt-1 text-sm text-muted">What each role can do. These rules are checked by the server on every action.</p>
        </div>
        <Link
          href="/dashboards/settings/users"
          className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover"
        >
          <UserCog size={16} /> Manage system users
        </Link>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {ROLE_RULES.map((role) => {
          const people = holders(role.key);
          return (
            <article key={role.key} data-testid={`role-${role.key}`} className="flex flex-col rounded-2xl border border-line bg-surface p-5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-ink">{role.name}</h3>
                  <p className="text-sm text-muted">{role.summary}</p>
                </div>
                <span className="shrink-0 rounded-full bg-soft px-2.5 py-1 text-xs font-bold text-ink-2">
                  {people.length} {people.length === 1 ? "user" : "users"}
                </span>
              </div>

              <div className="mt-4 grid flex-1 gap-4 sm:grid-cols-2">
                <ul className="space-y-1.5">
                  <li className="text-xs font-bold uppercase tracking-wide text-emerald-700">Can</li>
                  {role.can.map((item) => (
                    <li key={item} className="flex gap-2 text-sm text-ink-2">
                      <Check size={15} className="mt-0.5 shrink-0 text-emerald-600" /> {item}
                    </li>
                  ))}
                </ul>
                <ul className="space-y-1.5">
                  <li className="text-xs font-bold uppercase tracking-wide text-red-700">Can&apos;t</li>
                  {role.cannot.map((item) => (
                    <li key={item} className="flex gap-2 text-sm text-ink-2">
                      <X size={15} className="mt-0.5 shrink-0 text-red-500" /> {item}
                    </li>
                  ))}
                </ul>
              </div>

              <p className="mt-4 border-t border-line pt-3 text-xs text-muted">
                {people.length ? people.map((u) => u.name).join(", ") : "Nobody has this role yet."}
              </p>
            </article>
          );
        })}
      </div>
    </section>
  );
}
