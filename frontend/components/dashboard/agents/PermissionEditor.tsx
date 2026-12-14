"use client";

// The permission switches, one group at a time. Used by Agents -> Agent Settings -> Permissions.

import { useState } from "react";

import type { AgentPermissions } from "../shared/types";
import { BASE_AGENT_PERMISSIONS, PERMISSION_GROUPS } from "./permissionSchema";
import { PermissionSwitch } from "./PermissionSwitch";

const FULL_USER_KEYS = ["users.view", "users.edit", "users.block", "users.viewSessions", "users.terminateOwn", "users.terminateOther"];

export function PermissionEditor({ value, onChange }: { value: AgentPermissions; onChange: (next: AgentPermissions) => void }) {
  const [groupKey, setGroupKey] = useState(PERMISSION_GROUPS[0].key);
  const group = PERMISSION_GROUPS.find((g) => g.key === groupKey) ?? PERMISSION_GROUPS[0];
  const allowed = (key: string) => BASE_AGENT_PERMISSIONS.includes(key) || value[key] === "Allowed";
  const toggle = (key: string) => {
    if (BASE_AGENT_PERMISSIONS.includes(key)) return;
    onChange({ ...value, [key]: allowed(key) ? "Denied" : "Allowed" });
  };
  const setGroup = (on: boolean) => {
    const next = { ...value };
    group.permissions.forEach((p) => {
      if (!BASE_AGENT_PERMISSIONS.includes(p.key)) next[p.key] = on ? "Allowed" : "Denied";
    });
    onChange(next);
  };
  const fullUsers = FULL_USER_KEYS.every(allowed);
  const half = Math.ceil(group.permissions.length / 2);
  const all = group.permissions.every((p) => allowed(p.key));

  return (
    <div className="overflow-hidden rounded-xl border border-line" data-testid="permission-editor">
      <div className="flex flex-wrap gap-1 border-b border-line bg-soft px-2 pt-2">
        {PERMISSION_GROUPS.map((g) => {
          const on = g.permissions.filter((p) => allowed(p.key)).length;
          return (
            <button
              key={g.key}
              type="button"
              onClick={() => setGroupKey(g.key)}
              className={`-mb-px rounded-t-lg border-b-2 px-3 py-2 text-xs font-semibold ${g.key === group.key ? "border-primary bg-surface text-ink" : "border-transparent text-muted hover:text-ink"}`}
            >
              {g.label}
              <span className="ml-1 font-normal opacity-70">
                {on}/{g.permissions.length}
              </span>
            </button>
          );
        })}
      </div>
      <div className="p-4">
        <div className="mb-2 flex justify-end">
          <button type="button" onClick={() => setGroup(!all)} className="text-xs font-semibold text-ink hover:underline">
            {all ? "Turn all off" : "Turn all on"}
          </button>
        </div>
        {group.key === "users" && (
          <div className="mb-3 rounded-xl border border-line px-4">
            <PermissionSwitch
              strong
              label="Full control over users (same as admin)"
              allowed={fullUsers}
              testId="perm-full-user-control"
              onToggle={() => {
                const next = { ...value };
                FULL_USER_KEYS.forEach((k) => (next[k] = fullUsers ? "Denied" : "Allowed"));
                onChange(next);
              }}
            />
          </div>
        )}
        <div className="grid gap-x-8 sm:grid-cols-2">
          {[group.permissions.slice(0, half), group.permissions.slice(half)].map((column, i) => (
            <div key={i} className="divide-y divide-line-soft">
              {column.map((p) => (
                <PermissionSwitch
                  key={p.key}
                  label={p.label}
                  allowed={allowed(p.key)}
                  locked={BASE_AGENT_PERMISSIONS.includes(p.key)}
                  testId={`perm-${p.key}`}
                  onToggle={() => toggle(p.key)}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
