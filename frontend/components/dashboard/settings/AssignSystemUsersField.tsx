"use client";

// On the Add site / Add router forms: which system users may work at this site or on this router.
// Only the owner (or an Administrator) sees it; users with "All sites" already have it.

import Link from "next/link";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { useMe } from "@/components/dashboard/shared/useMe";
import { ACCESS_ROLE_PRESETS } from "@/components/dashboard/settings/systemUsersSchema";

export function AssignSystemUsersField({ value, onChange, what }: { value: string[]; onChange: (ids: string[]) => void; what: "site" | "router" }) {
  const { systemUsers } = useDashboard();
  const me = useMe();
  if (me?.staff && me.staff.role !== "administrator") return null;
  const candidates = systemUsers.filter((u) => !u.isOwner && u.accessRoleKey !== "administrator" && !u.allSites);
  const roleName = (key: string) => ACCESS_ROLE_PRESETS.find((r) => r.key === key)?.name ?? key;
  return (
    <div data-testid="assign-system-users">
      <span className="mb-2 block text-sm font-semibold text-[#525252]">System users who can work {what === "site" ? "at this site" : "on this router"}</span>
      {candidates.length === 0 ? (
        <p className="text-xs text-[#a3a3a3]">
          No system users to give it to.{" "}
          <Link href="/dashboards/settings/users/create" className="font-semibold text-[#1a1a1a] underline">
            Add a system user
          </Link>
        </p>
      ) : (
        <div className="max-h-44 space-y-1 overflow-y-auto rounded-xl border border-[#e6e6e6] p-3">
          {candidates.map((u) => (
            <label key={u.id} className="flex items-center gap-2 text-sm text-[#525252]">
              <input
                type="checkbox"
                checked={value.includes(u.id)}
                onChange={() => onChange(value.includes(u.id) ? value.filter((x) => x !== u.id) : [...value, u.id])}
              />
              {u.name} <span className="text-xs text-[#a3a3a3]">· {roleName(u.accessRoleKey)}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
