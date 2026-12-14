"use client";

// Edit a system user in a pop-up, so you stay on the users list.

import { useState, type FormEvent } from "react";
import { PasswordInput } from "@/components/shared/PasswordInput";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { ModalFrame } from "@/components/dashboard/agents/detail/ModalFrame";
import { ACCESS_ROLE_PRESETS } from "@/components/dashboard/settings/systemUsersSchema";
import { useMe } from "@/components/dashboard/shared/useMe";
import { SiteRouterAccessPicker, type SiteRouterAccess } from "@/components/dashboard/settings/SiteRouterAccessPicker";

export function EditSystemUserModal({ userId, onClose }: { userId: string; onClose: () => void }) {
  const { systemUsers, updateSystemUser, showToast } = useDashboard();
  const user = systemUsers.find((u) => u.id === userId);

  const [avatarDataUrl, setAvatarDataUrl] = useState<string | null>(user?.avatarDataUrl ?? null);
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const me = useMe();
  const [accessRoleKey, setAccessRoleKey] = useState(user?.accessRoleKey ?? "");
  const [password, setPassword] = useState("");
  const [active, setActive] = useState(user?.status !== "Suspended");
  const [access, setAccess] = useState<SiteRouterAccess>({ allSites: !!user?.allSites, siteIds: user?.siteIds ?? [], routerIps: user?.routerIps ?? [] });

  if (!user) return null;

  function handlePhotoChange(file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setAvatarDataUrl(typeof reader.result === "string" ? reader.result : null);
    reader.readAsDataURL(file);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || !email.trim()) {
      showToast("Name and email are required.");
      return;
    }
    if (!accessRoleKey) {
      showToast("Choose an Access Role.");
      return;
    }
    if (password && password.length < 8) {
      showToast("The new password needs at least 8 characters.");
      return;
    }
    updateSystemUser(user!.id, {
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim(),
      accessRoleKey,
      avatarDataUrl,
      // Owner: signs in with their own account. Others: a new password only if one was typed.
      ...(user!.isOwner ? {} : { ...access, status: active ? "Active" : "Suspended", ...(password ? { password } : {}) }),
    });
    onClose();
  }

  return (
    <ModalFrame title="Edit User" subtitle={user.name} onClose={onClose} widthClass="max-w-2xl" testId="edit-user-modal">
      <form onSubmit={handleSubmit} className="space-y-5">
        <article className="overflow-hidden rounded-2xl border border-line bg-surface ">
          <div className="border-b border-line px-6 py-4">
            <h3 className="text-sm font-bold text-ink">User Information</h3>
          </div>
          <div className="space-y-6 p-6">
            <div>
              <span className="mb-2 block text-sm font-semibold text-ink-2">Profile Photo</span>
              <label className="flex h-28 w-28 cursor-pointer flex-col items-center justify-center rounded-full border-2 border-dashed border-line bg-surface p-2 text-center text-xs text-muted hover:border-focus">
                {avatarDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={avatarDataUrl} alt="Profile preview" className="h-full w-full rounded-full object-cover" />
                ) : (
                  <span>
                    Drag &amp; Drop your files or <span className="font-bold text-ink">Browse</span>
                  </span>
                )}
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  className="hidden"
                  onChange={(event) => handlePhotoChange(event.target.files?.[0])}
                />
              </label>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-ink-2">
                  Name<span className="text-red-500">*</span>
                </span>
                <input
                  required
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
                />
              </label>

              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-ink-2">
                  Email<span className="text-red-500">*</span>
                </span>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
                />
              </label>

              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-ink-2">Phone</span>
                <input
                  value={phone}
                  onChange={(event) => setPhone(event.target.value.replace(/[^0-9]/g, ""))}
                  placeholder="e.g., 256753090879"
                  className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
                />
                <span className="mt-1.5 block text-xs text-faint">
                  Include country code without + (e.g., 256 for Uganda)
                </span>
              </label>
              {!user.isOwner && (
                <label className="block">
                  <span className="mb-2 block text-sm font-semibold text-ink-2">New password</span>
                  <PasswordInput
                   
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={user.password ? "Leave blank to keep the current one" : "Set one so they can sign in"}
                    className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
                  />
                </label>
              )}
              {!user.isOwner && (
                <label className="flex items-center gap-2 self-end pb-3 text-sm font-semibold text-ink-2">
                  <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
                  Can sign in (untick to switch their access off)
                </label>
              )}
            </div>
          </div>
        </article>

        <article className="overflow-hidden rounded-2xl border border-line bg-surface ">
          <div className="border-b border-line px-6 py-4">
            <h3 className="text-sm font-bold text-ink">Roles &amp; Permissions</h3>
          </div>
          <div className="p-6">
            <label className="block sm:max-w-sm">
              <span className="mb-2 block text-sm font-semibold text-ink-2">
                Access Role<span className="text-red-500">*</span>
              </span>
              <select
                required
                value={accessRoleKey}
                onChange={(event) => setAccessRoleKey(event.target.value)}
                disabled={user.isOwner}
                className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus disabled:bg-surface disabled:text-faint"
              >
                <option value="">Select an option</option>
                {ACCESS_ROLE_PRESETS.filter((role) => role.key !== "administrator" || !me?.staff || me.staff.role === "administrator").map((role) => (
                  <option key={role.key} value={role.key}>
                    {role.name}
                  </option>
                ))}
              </select>
              {user.isOwner && (
                <span className="mt-1.5 block text-xs text-faint">
                  The account owner always keeps the Administrator role.
                </span>
              )}
              {ACCESS_ROLE_PRESETS.find((r) => r.key === accessRoleKey) && (
                <span className="mt-1.5 block text-xs text-muted">{ACCESS_ROLE_PRESETS.find((r) => r.key === accessRoleKey)?.description}</span>
              )}
            </label>
          </div>
        </article>

        {!user.isOwner && (
          <article className="overflow-hidden rounded-2xl border border-line bg-surface ">
            <div className="border-b border-line px-6 py-4">
              <h3 className="text-sm font-bold text-ink">Sites &amp; routers</h3>
              <p className="mt-1 text-xs text-muted">They only see these sites and routers, and the users, packages and sales on them.</p>
            </div>
            <div className="p-6">
              <SiteRouterAccessPicker value={access} onChange={setAccess} locked={accessRoleKey === "administrator"} />
            </div>
          </article>
        )}

        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          <button type="submit" data-testid="edit-user-save" className="rounded-xl bg-primary px-5 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover">
            Save changes
          </button>
          <button type="button" onClick={onClose} className="rounded-xl border border-line bg-surface px-5 py-3 text-sm font-bold text-ink-2 hover:bg-soft">
            Cancel
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}
