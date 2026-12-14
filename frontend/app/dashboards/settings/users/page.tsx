"use client";

import { useState } from "react";
import Link from "next/link";
import { Pencil, Plus, Search, ShieldCheck, Trash2 } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { EditSystemUserModal } from "@/components/dashboard/settings/EditSystemUserModal";
import { ConfirmDialog } from "@/components/dashboard/shared/ConfirmDialog";
import {
  ACCESS_ROLE_PRESETS,
  canRemoveSystemUser,
  pickSuccessor,
  type SystemUser,
} from "@/components/dashboard/settings/systemUsersSchema";
import { roleRuleOf } from "@/components/dashboard/settings/roleRules";

export default function SystemUsersPage() {
  const { systemUsers, deleteSystemUser, accessRoleOverrides } = useDashboard();
  const [query, setQuery] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<SystemUser | null>(null);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);

  // With a single user there is nothing that can be removed — no Delete
  // option is offered at all until someone else has been added.
  const onlyOneUser = (systemUsers.length <= 1) && !!systemUsers[0]?.isOwner;
  const successor =
    deleteTarget && deleteTarget.isOwner ? pickSuccessor(systemUsers, deleteTarget.id) : null;

  function accessSummary(user: (typeof systemUsers)[number]) {
    if (user.isOwner || user.accessRoleKey === "administrator" || user.allSites) return "All sites";
    const sites = user.siteIds?.length ?? 0;
    const routers = user.routerIps?.length ?? 0;
    if (!sites && !routers) return "None given yet";
    return [sites && `${sites} site${sites === 1 ? "" : "s"}`, routers && `${routers} router${routers === 1 ? "" : "s"}`].filter(Boolean).join(", ");
  }

  function roleLabel(roleKey: string) {
    const override = accessRoleOverrides[roleKey];
    if (override?.name) return override.name;
    return ACCESS_ROLE_PRESETS.find((r) => r.key === roleKey)?.name ?? roleRuleOf(roleKey).name;
  }

  const visibleUsers = systemUsers.filter((user) => {
    if (!query) return true;
    const q = query.toLowerCase();
    return (
      user.name.toLowerCase().includes(q) ||
      user.email.toLowerCase().includes(q) ||
      user.phone.toLowerCase().includes(q)
    );
  });

  function initialsFor(name: string) {
    return name
      .trim()
      .split(/\s+/)
      .map((part) => part[0])
      .slice(0, 2)
      .join("")
      .toUpperCase();
  }

  function handleDelete(user: SystemUser) {
    if (!canRemoveSystemUser(systemUsers, user.id)) return;
    setDeleteTarget(user);
  }

  function confirmDelete() {
    if (deleteTarget) deleteSystemUser(deleteTarget.id);
    setDeleteTarget(null);
  }

  return (
    <section className="w-full">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-3xl font-bold tracking-tight md:text-4xl">System users</h2>
          <p className="mt-1 text-sm text-muted">People with their own login to this dashboard. Their role decides what they can do.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name, email or phone"
              className="h-10 w-64 rounded-xl border border-line bg-surface pl-8 pr-3 text-sm outline-none focus:border-focus"
            />
          </div>
          <Link href="/dashboards/settings/roles" className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-bold text-ink-2 hover:bg-soft">
            <ShieldCheck size={16} /> What each role can do
          </Link>
          <Link
            href="/dashboards/settings/users/create"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-on-primary hover:bg-primary-hover"
          >
            <Plus size={16} /> Add user
          </Link>
        </div>
      </div>

      {onlyOneUser && (
        <p data-testid="only-user-note" className="mb-4 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-muted">
          You&apos;re the only user. Add someone first; after that you can remove users (if the owner is removed, the next user takes over).
        </p>
      )}

      <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="bg-soft-2 text-xs font-semibold uppercase tracking-wide text-muted">
              <tr>
                <th className="px-5 py-3">User</th>
                <th className="px-5 py-3">Role</th>
                <th className="px-5 py-3">Sites &amp; routers</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visibleUsers.map((user) => {
                const rule = roleRuleOf(user.accessRoleKey);
                const status = user.isOwner
                  ? { text: "Owner", cls: "bg-blue-100 text-blue-800" }
                  : user.status === "Suspended"
                    ? { text: "Switched off", cls: "bg-red-100 text-red-700" }
                    : !user.password
                      ? { text: "No password yet", cls: "bg-amber-100 text-amber-800" }
                      : { text: "Can sign in", cls: "bg-emerald-100 text-emerald-700" };
                return (
                  <tr key={user.id} data-testid="system-user-row" className="align-middle">
                    <td className="px-5 py-3.5">
                      <Link href={`/dashboards/settings/users/${user.id}`} className="flex items-center gap-3">
                        {user.avatarDataUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={user.avatarDataUrl} alt={user.name} className="h-9 w-9 shrink-0 rounded-full object-cover" />
                        ) : (
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-soft text-xs font-bold text-ink-2">{initialsFor(user.name)}</span>
                        )}
                        <span className="min-w-0">
                          <span className="block font-bold text-ink hover:underline">{user.name}</span>
                          <span className="block truncate text-xs text-muted">
                            {user.email}
                            {user.phone ? ` · ${user.phone}` : ""}
                          </span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="block font-semibold text-ink">{roleLabel(user.accessRoleKey)}</span>
                      <span className="block text-xs text-muted">{rule.summary}</span>
                    </td>
                    <td className="px-5 py-3.5 text-ink-2">{accessSummary(user)}</td>
                    <td className="px-5 py-3.5">
                      <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${status.cls}`}>{status.text}</span>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          data-testid="user-edit"
                          onClick={() => setEditingUserId(user.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-bold text-ink-2 hover:bg-soft"
                        >
                          <Pencil size={13} /> Edit
                        </button>
                        {!onlyOneUser && (
                          <button
                            type="button"
                            onClick={() => handleDelete(user)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50"
                          >
                            <Trash2 size={13} /> Remove
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {visibleUsers.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-sm text-muted">
                    {query ? "No users match your search." : "No system users yet. Use Add user to give someone their own login."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </article>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Remove this user?"
        subtitle={deleteTarget?.name}
        confirmLabel="Yes, remove user"
        cancelLabel="Keep them"
        points={[
          `${deleteTarget?.name ?? "They"} will lose access to this dashboard straight away.`,
          successor ? (
            <span key="succession">
              {deleteTarget?.name} is the account owner, so <strong>{successor.name}</strong> will become the admin
              and take over ownership
              {successor.accessRoleKey !== "administrator" ? " (and be given the Administrator role)" : ""}.
            </span>
          ) : (
            "Everyone else keeps their access and roles exactly as they are."
          ),
          "This can't be undone — to bring them back you'd add them again as a new user.",
        ]}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
      {editingUserId && <EditSystemUserModal userId={editingUserId} onClose={() => setEditingUserId(null)} />}
    </section>
  );
}
