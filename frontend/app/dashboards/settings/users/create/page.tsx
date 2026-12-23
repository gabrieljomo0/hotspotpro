"use client";

import { compressImage } from "@/components/portal/compressImage";
import { useState, type FormEvent } from "react";
import { PasswordInput } from "@/components/shared/PasswordInput";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { ACCESS_ROLE_PRESETS } from "@/components/dashboard/settings/systemUsersSchema";
import { useMe } from "@/components/dashboard/shared/useMe";
import { SiteRouterAccessPicker, type SiteRouterAccess } from "@/components/dashboard/settings/SiteRouterAccessPicker";

export default function CreateSystemUserPage() {
  const navigate = useRouter();
  const { addSystemUser, showToast, systemUsers } = useDashboard();

  const [avatarDataUrl, setAvatarDataUrl] = useState<string | null>(null);
  const [avatarFileName, setAvatarFileName] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const me = useMe();
  const [accessRoleKey, setAccessRoleKey] = useState("");
  const [access, setAccess] = useState<SiteRouterAccess>({ allSites: false, siteIds: [], routerIps: [] });

  function handlePhotoChange(file: File | undefined) {
    if (!file) return;
    setAvatarFileName(file.name);
    void compressImage(file, 400).then(setAvatarDataUrl);
  }

  function resetForm() {
    setAvatarDataUrl(null);
    setAvatarFileName(null);
    setName("");
    setEmail("");
    setPhone("");
    setPassword("");
    setPasswordConfirmation("");
    setAccessRoleKey("");
    setAccess({ allSites: false, siteIds: [], routerIps: [] });
  }

  function validate(): string | null {
    if (!name.trim()) return "Name is required.";
    if (!email.trim()) return "Email is required.";
    if (systemUsers.some((u) => u.email.trim().toLowerCase() === email.trim().toLowerCase())) return "Someone here already signs in with this email.";
    if (!password) return "Password is required.";
    if (password.length < 8) return "The password needs at least 8 characters.";
    if (password !== passwordConfirmation) return "Password confirmation doesn't match.";
    if (!accessRoleKey) return "Choose an Access Role.";
    return null;
  }

  function handleSubmit(event: FormEvent, andCreateAnother = false) {
    event.preventDefault();
    const error = validate();
    if (error) {
      showToast(error);
      return;
    }
    addSystemUser({
      name: name.trim(),
      email: email.trim(),
      phone: phone.trim(),
      accessRoleKey,
      avatarDataUrl,
      password,
      status: "Active",
      ...access,
    });
    if (andCreateAnother) {
      resetForm();
      return;
    }
    navigate.push("/dashboards/settings/users");
  }

  return (
    <section className="w-full">
      <nav className="mb-4 flex items-center gap-1.5 text-sm text-muted">
        <Link href="/dashboards/settings/users" className="hover:text-ink">
          Users
        </Link>
        <ChevronRight size={14} />
        <span className="font-semibold text-ink">Create</span>
      </nav>
      <h2 className="mb-6 text-3xl font-bold tracking-tight md:text-4xl">Create User</h2>

      <form onSubmit={(event) => handleSubmit(event, false)} className="space-y-6">
        <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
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
                ) : avatarFileName ? (
                  <span className="font-semibold text-ink">{avatarFileName}</span>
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

              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-ink-2">
                  Password<span className="text-red-500">*</span>
                </span>
                <PasswordInput
                  required
                 
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
                />
              </label>

              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-ink-2">Password confirmation</span>
                <PasswordInput
                 
                  value={passwordConfirmation}
                  onChange={(event) => setPasswordConfirmation(event.target.value)}
                  className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
                />
              </label>
            </div>
          </div>
        </article>

        <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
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
                className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
              >
                <option value="">Select an option</option>
                {ACCESS_ROLE_PRESETS.filter((role) => role.key !== "administrator" || !me?.staff || me.staff.role === "administrator").map((role) => (
                  <option key={role.key} value={role.key}>
                    {role.name}
                  </option>
                ))}
              </select>
              {ACCESS_ROLE_PRESETS.find((r) => r.key === accessRoleKey) && (
                <span className="mt-1.5 block text-xs text-muted">{ACCESS_ROLE_PRESETS.find((r) => r.key === accessRoleKey)?.description}</span>
              )}
            </label>
          </div>
        </article>

        <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_8px_24px_rgba(26,26,26,0.06)]">
          <div className="border-b border-line px-6 py-4">
            <h3 className="text-sm font-bold text-ink">Sites &amp; routers</h3>
            <p className="mt-1 text-xs text-muted">They only see these sites and routers, and the users, packages and sales on them.</p>
          </div>
          <div className="p-6">
            <SiteRouterAccessPicker value={access} onChange={setAccess} locked={accessRoleKey === "administrator"} />
          </div>
        </article>

        <div className="flex flex-wrap gap-2">
          <button type="submit" className="rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-600">
            Create
          </button>
          <button
            type="button"
            onClick={(event) => handleSubmit(event, true)}
            className="rounded-xl border border-line bg-surface px-5 py-3 text-sm font-bold text-ink-2 hover:bg-surface"
          >
            Create &amp; create another
          </button>
          <button
            type="button"
            onClick={() => navigate.push("/dashboards/settings/users")}
            className="rounded-xl border border-line bg-surface px-5 py-3 text-sm font-bold text-ink-2 hover:bg-surface"
          >
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
