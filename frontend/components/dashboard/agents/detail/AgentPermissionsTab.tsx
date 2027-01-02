"use client";

// Everything one agent may do, in one place: the kind of agent, how they get vouchers, and each permission.
// Who can sign in is on Access; messages, alerts and reselling prices are on Settings.

import { Lock } from "lucide-react";
import { useState } from "react";

import { useDashboard } from "../../context/DashboardContext";
import { localizeAmountString } from "../../shared/currency";
import type { AgentPermissions, AgentProfile } from "../../shared/types";
import { creatorPackageNames } from "../agentPackages";
import { applyAgentRestrictions, CREATE_VOUCHER_PERMISSIONS, settingsOf, VOUCHER_MODES, voucherModeOf, type AgentVoucherMode } from "../agentSettings";
import { BASE_AGENT_PERMISSIONS, countByState, PERMISSION_GROUPS } from "../permissionSchema";
import { PermissionSwitch } from "../PermissionSwitch";
import { Panel, Row, SaveBar, Toggle } from "./ui";

const KINDS = [
  { value: "standard", label: "Ready to work", about: "Everything a normal agent needs." },
  { value: "voucherCreator", label: "Vouchers only", about: "Makes, sells and prints vouchers. Nothing else." },
  { value: "viewOnly", label: "Viewer only", about: "Can look, can't change anything." },
  { value: "custom", label: "Custom", about: "What you switched on below." },
] as const;

const SHORT_MODE: Record<AgentVoucherMode, string> = {
  self: "Free, as many as they need.",
  prepaid: "Paid from their wallet.",
  admin: "They can't make any.",
};

const FULL_USER_KEYS = ["users.view", "users.edit", "users.block", "users.viewSessions", "users.terminateOwn", "users.terminateOther"];
const box = (on: boolean) => `rounded-xl border px-3 py-2.5 text-left ${on ? "border-focus bg-tint" : "border-line hover:bg-soft"}`;
const chip = (on: boolean) => `whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold ${on ? "border-focus bg-tint text-ink" : "border-line text-muted hover:bg-soft hover:text-ink"}`;

export function AgentPermissionsTab({ agent }: { agent: AgentProfile }) {
  const { packages, applyAgentDashboardMode, setAgentRights } = useDashboard();
  const [groupKey, setGroupKey] = useState(PERMISSION_GROUPS[0].key);
  const [draft, setDraft] = useState<AgentPermissions | null>(null);

  if (agent.isDefault) {
    return (
      <div data-testid="permissions-tab">
        <Panel title="Permissions" note="This is your own agent account.">
          <p className="flex items-center gap-2 py-4 text-sm text-ink-2">
            <Lock size={16} className="shrink-0 text-muted" />
            Every permission is always on for it. This can&apos;t be changed.
          </p>
        </Panel>
      </div>
    );
  }

  const settings = settingsOf(agent);
  const saved = applyAgentRestrictions(agent).permissions; // what they can really do
  const shown = draft ?? saved;
  const mode = voucherModeOf(agent);
  const getsOnly = mode === "admin";
  const locked = (key: string) => BASE_AGENT_PERMISSIONS.includes(key) || (getsOnly && CREATE_VOUCHER_PERMISSIONS.includes(key));
  const isOn = (key: string) => BASE_AGENT_PERMISSIONS.includes(key) || shown[key] === "Allowed";
  const change = (keys: string[], on: boolean) => {
    const next = { ...shown };
    keys.forEach((key) => { if (!locked(key)) next[key] = on ? "Allowed" : "Denied"; });
    setDraft(next);
  };
  const changed = Object.keys(shown).filter((key) => shown[key] !== saved[key]);
  const group = PERMISSION_GROUPS.find((g) => g.key === groupKey) ?? PERMISSION_GROUPS[0];
  const half = Math.ceil(group.permissions.length / 2);
  const allUsers = FULL_USER_KEYS.every(isOn);

  function save() {
    const permissions = { ...shown };
    BASE_AGENT_PERMISSIONS.forEach((key) => (permissions[key] = "Allowed"));
    // Switched off only because you send them their vouchers: kept for when they may make them again.
    if (getsOnly) CREATE_VOUCHER_PERMISSIONS.forEach((key) => (permissions[key] = agent.permissions[key]));
    // What they see of their sales is decided by these permissions alone.
    setAgentRights(agent.id, { permissions, settings: { allowViewSalesCommission: true } });
    setDraft(null);
  }

  function pickMode(next: AgentVoucherMode) {
    if (next === mode) return;
    setDraft(null);
    setAgentRights(agent.id, {
      settings: { allowCreateVouchers: next !== "admin" },
      requiresWalletFunding: next === "prepaid",
      // A viewer who may now make vouchers needs the permission for it too.
      ...(next !== "admin" && agent.permissions["voucher.generate"] !== "Allowed" && agent.permissions["voucher.sell"] !== "Allowed"
        ? { permissions: { ...agent.permissions, "voucher.view": "Allowed", "voucher.generate": "Allowed", "voucher.print": "Allowed" } } : {}),
    });
  }

  const chosen = creatorPackageNames(agent) ?? [];
  const setPackages = (names: string[]) => setAgentRights(agent.id, { allowedPackageNames: names });

  return (
    <div className="space-y-4" data-testid="permissions-tab">
      <Panel
        title="What kind of agent"
        info="New agents start Ready to work. Pick another kind, or change single permissions below: then it says Custom."
        action={
          <span className="text-right" data-testid="perm-allowed-count">
            <span className="text-lg font-black tabular-nums text-ink">{countByState(saved, "Allowed")}</span>
            <span className="text-xs font-semibold text-muted"> of {Object.keys(saved).length} allowed</span>
          </span>
        }
      >
        <div role="radiogroup" aria-label="What kind of agent" className="grid gap-2 py-3 sm:grid-cols-2 lg:grid-cols-4">
          {KINDS.map((k) => {
            const on = (agent.dashboardMode ?? "custom") === k.value;
            return (
              <button
                key={k.value}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={k.value === "custom" && !on}
                data-testid={`agent-kind-${k.value}`}
                onClick={() => { if (on) return; setDraft(null); applyAgentDashboardMode(agent.id, k.value); }}
                className={`${box(on)} disabled:cursor-default disabled:opacity-60 disabled:hover:bg-transparent`}
              >
                <span className="block text-sm font-bold text-ink">{k.label}</span>
                <span className="block text-xs text-muted">{k.about}</span>
              </button>
            );
          })}
        </div>
      </Panel>

      <Panel
        title="Vouchers"
        note="Saved as soon as you pick."
        testId="voucher-mode-panel"
        info={<span className="block space-y-1.5">{VOUCHER_MODES.map((m) => <span key={m.value} className="block"><strong>{m.label}:</strong> {m.description}</span>)}</span>}
      >
        <div role="radiogroup" aria-label="How this agent gets vouchers" className="grid gap-2 py-3 md:grid-cols-3" data-testid="agent-voucher-mode">
          {VOUCHER_MODES.map((m) => (
            <button key={m.value} type="button" role="radio" aria-checked={mode === m.value} data-testid={`voucher-mode-${m.value}`} onClick={() => pickMode(m.value)} className={box(mode === m.value)}>
              <span className="block text-sm font-bold text-ink">{m.label}</span>
              <span className="block text-xs text-muted">{SHORT_MODE[m.value]}</span>
            </button>
          ))}
        </div>
        {!getsOnly && (
          <div className="border-t border-line-soft py-3" data-testid="creator-packages">
            <p className="mb-2 text-sm font-semibold text-ink">Packages they can make vouchers from</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" aria-pressed={chosen.length === 0} onClick={() => setPackages([])} className={chip(chosen.length === 0)}>All</button>
              {packages.filter((pkg) => pkg.status === "Active" || chosen.includes(pkg.name)).map((pkg) => {
                const on = chosen.includes(pkg.name);
                return (
                  <button key={pkg.id} type="button" aria-pressed={on} onClick={() => setPackages(on ? chosen.filter((n) => n !== pkg.name) : [...chosen, pkg.name])} className={chip(on)}>
                    {pkg.name} · {localizeAmountString(pkg.price)}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div className="grid gap-x-8 border-t border-line-soft md:grid-cols-3">
          {!getsOnly && (
            <Row label="Choose their own codes" help="Off: the codes are made for them.">
              <Toggle label="Choose their own voucher codes" testId="own-codes" on={settings.allowCustomVoucherCredentials} onChange={(v) => setAgentRights(agent.id, { settings: { allowCustomVoucherCredentials: v } })} />
            </Row>
          )}
          <Row label="Top up their own wallet">
            <Toggle label="Allow wallet top-up" testId="own-topup" on={!!agent.allowWalletTopUp} onChange={(v) => setAgentRights(agent.id, { allowWalletTopUp: v })} />
          </Row>
          <Row label="See the routers they are on">
            <Toggle label="Routers they are on" testId="own-routers" on={settings.allowViewAssignedRouters} onChange={(v) => setAgentRights(agent.id, { settings: { allowViewAssignedRouters: v } })} />
          </Row>
        </div>
      </Panel>

      <section className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="flex flex-wrap gap-2 border-b border-line px-4 py-3" data-testid="perm-groups">
          {PERMISSION_GROUPS.map((g) => {
            const on = g.permissions.filter((p) => isOn(p.key)).length;
            return (
              <button key={g.key} type="button" onClick={() => setGroupKey(g.key)} className={chip(group.key === g.key)}>
                {g.label}
                <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] ${on === g.permissions.length ? "bg-emerald-100 text-emerald-700" : on === 0 ? "bg-soft text-faint" : "bg-amber-100 text-amber-800"}`}>
                  {on}/{g.permissions.length}
                </span>
              </button>
            );
          })}
        </div>
        <div className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold text-ink">{group.label}</p>
            <div className="flex gap-2 text-xs font-semibold">
              <button type="button" data-testid="perm-group-all" onClick={() => change(group.permissions.map((p) => p.key), true)} className="rounded-lg border border-line px-3 py-1.5 text-ink-2 hover:bg-soft">Allow all here</button>
              <button type="button" data-testid="perm-group-none" onClick={() => change(group.permissions.map((p) => p.key), false)} className="rounded-lg border border-line px-3 py-1.5 text-ink-2 hover:bg-soft">Turn all off here</button>
            </div>
          </div>
          {group.key === "voucher" && getsOnly && <p className="mb-2 text-xs text-muted" data-testid="perm-gets-only">You send this agent their vouchers, so making vouchers is off.</p>}
          {group.key === "users" && (
            <div className="mb-3 rounded-xl border border-line bg-soft px-4">
              <PermissionSwitch strong label="Full control over users (same as admin)" allowed={allUsers} testId="perm-full-user-control" onToggle={() => change(FULL_USER_KEYS, !allUsers)} />
            </div>
          )}
          <div className="grid gap-x-8 sm:grid-cols-2">
            {[group.permissions.slice(0, half), group.permissions.slice(half)].map((column, i) => (
              <div key={i} className="divide-y divide-line-soft">
                {column.map((p) => (
                  <PermissionSwitch key={p.key} label={p.label} allowed={isOn(p.key)} locked={locked(p.key)} lockedNote={BASE_AGENT_PERMISSIONS.includes(p.key) ? "(always on)" : ""} testId={`perm-${p.key}`} onToggle={() => change([p.key], !isOn(p.key))} />
                ))}
              </div>
            ))}
          </div>
        </div>
      </section>

      <SaveBar dirty={changed.length > 0} onSave={save} onCancel={() => setDraft(null)} saveLabel={changed.length > 1 ? `Save ${changed.length} changes` : "Save"} />
    </div>
  );
}
