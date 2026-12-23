"use client";

// The "Clean-up" sub-tab under a router's Hotspot section: prune inactive
// users and wipe expired vouchers, on
// their own schedule for THIS router. Edits are a draft until Save.

import { useEffect, useState } from "react";
import { Check, Play } from "lucide-react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { Toggle } from "@/components/dashboard/settings/SettingsFormControls";
import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { expiredVouchersFor, inactiveUsers, type RouterCleanupSettings } from "../routerCleanup";

function DaysInput({ id, value, onChange, disabled }: { id: string; value: number; onChange: (n: number) => void; disabled?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <input
        data-testid={id}
        type="number"
        min={1}
        max={365}
        disabled={disabled}
        value={Number.isFinite(value) ? value : ""}
        onChange={(e) => onChange(Math.max(1, Math.min(365, Math.floor(Number(e.target.value) || 1))))}
        className="h-10 w-20 rounded-lg border border-line-strong bg-surface px-2 text-center text-sm text-link outline-none focus:border-focus disabled:bg-soft disabled:text-faint"
      />
      <span className="text-sm text-ink-2">days</span>
    </span>
  );
}

function Row({
  testId,
  title,
  blurb,
  on,
  onToggle,
  children,
  preview,
}: {
  testId: string;
  title: string;
  blurb: string;
  on: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  preview: string;
}) {
  return (
    <div data-testid={testId} className="rounded-xl border border-line p-4">
      <div className="flex items-start gap-3">
        <span data-testid={`${testId}-switch`} className="pt-0.5">
          <Toggle label={title} checked={on} onChange={onToggle} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-link">{title}</p>
          <p className="text-xs text-muted">{blurb}</p>
          {on && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {children}
              <span data-testid={`${testId}-preview`} className="rounded-md bg-soft px-2.5 py-1 text-xs font-semibold text-ink-2">
                {preview}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function CleanupTab({ router }: { router: Pick<RouterInfo, "ip" | "name"> }) {
  const { getRouterCleanup, updateRouterCleanup, runRouterCleanup, routerCleanup, users, vouchers, voucherBatches, agents, routers, showToast } = useDashboard();
  const saved = getRouterCleanup(router.ip);
  const [draft, setDraft] = useState<RouterCleanupSettings>(saved);
  // Saved settings load just after the first render.
  useEffect(() => {
    setDraft(getRouterCleanup(router.ip));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.ip, routerCleanup]);

  const dirty = JSON.stringify({ ...draft, lastRunMs: 0 }) !== JSON.stringify({ ...saved, lastRunMs: 0 });
  const set = (u: Partial<RouterCleanupSettings>) => setDraft((d) => ({ ...d, ...u }));
  const routerOf = (v: { agentId: string }) => agents.find((a) => a.id === v.agentId)?.routerIp ?? null;

  const inactive = inactiveUsers(users, router.ip, draft.pruneAfterDays, undefined, vouchers, voucherBatches, routers.find((r) => r.ip === router.ip)?.liveUsers ?? []).length;
  const expired = expiredVouchersFor(vouchers, voucherBatches, router.ip, draft.vouchersAfterDays, routerOf).length;
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

  async function runNow() {
    if (dirty) {
      showToast("Save your changes first.");
      return;
    }
    const ok = await askConfirm(
      "Run clean-up now? This removes what matches your settings on this router, for the switches that are on: inactive users (to the Trash) and expired vouchers (for good).",
      "Run clean-up",
    );
    if (!ok) return;
    const r = await runRouterCleanup(router.ip);
    if (!r) return;
    showToast(`Clean-up done: removed ${plural(r.users, "inactive user")} and ${plural(r.vouchers, "expired voucher")}.`);
  }

  const last = saved.lastRunMs ? new Date(saved.lastRunMs).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "Never";

  return (
    <article data-testid="cleanup-tab" className="rounded-2xl border border-line bg-surface p-6 md:p-8">
      <h3 className="text-lg font-bold text-link">Clean-up</h3>
      <p className="mb-6 text-sm text-muted">
        Keep {router.name.split(" (")[0]} tidy automatically. Each switch below is off until you turn it on, and the clean-up runs once a day at the time you choose.
      </p>

      <div className="space-y-4">
        <Row
          testId="cleanup-prune"
          title="Prune inactive users"
          blurb="Remove users who logged in once but have not been online again since their first day. They go to the Trash, where you can restore them for 7 days."
          on={draft.pruneEnabled}
          onToggle={() => set({ pruneEnabled: !draft.pruneEnabled })}
          preview={`${plural(inactive, "user")} would be removed now`}
        >
          <span className="text-sm text-ink-2">First logged in more than</span>
          <DaysInput id="cleanup-prune-days" value={draft.pruneAfterDays} onChange={(n) => set({ pruneAfterDays: n })} />
        </Row>

        <Row
          testId="cleanup-vouchers"
          title="Wipe expired vouchers"
          blurb="Delete vouchers on this router that have expired."
          on={draft.vouchersEnabled}
          onToggle={() => set({ vouchersEnabled: !draft.vouchersEnabled })}
          preview={`${plural(expired, "voucher")} would be wiped now`}
        >
          <span className="text-sm text-ink-2">Expired for at least</span>
          <DaysInput id="cleanup-vouchers-days" value={draft.vouchersAfterDays} onChange={(n) => set({ vouchersAfterDays: n })} />
        </Row>

        <p className="rounded-xl bg-soft-2 p-3 text-xs text-ink-2">
          How long a phone is remembered (and logged back in by itself) is set once for every router under
          Main hotspot settings → Devices &amp; sessions → Remember devices for.
        </p>

        <div className="rounded-xl bg-soft p-4">
          <label className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-bold text-link">Run every day at</span>
            <input
              data-testid="cleanup-time"
              type="time"
              value={draft.runAt}
              onChange={(e) => set({ runAt: e.target.value || "03:00" })}
              className="h-10 rounded-lg border border-line-strong bg-surface px-3 text-sm text-link outline-none focus:border-focus"
            />
            <span className="text-xs text-muted">A quiet hour is best. Last run: <strong data-testid="cleanup-last">{last}</strong></span>
          </label>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          data-testid="cleanup-run"
          onClick={runNow}
          className="inline-flex h-11 items-center gap-2 rounded-xl border border-line-strong bg-surface px-4 text-sm font-bold text-link hover:bg-soft"
        >
          <Play size={15} /> Run clean-up now
        </button>
        <div className="flex items-center gap-3">
          {dirty && <span className="text-xs font-semibold text-link">Unsaved changes</span>}
          {dirty && (
            <button
              type="button"
              data-testid="cleanup-cancel"
              onClick={() => setDraft(saved)}
              className="inline-flex h-11 items-center rounded-xl border border-focus bg-surface px-5 text-sm font-bold text-link hover:bg-soft"
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            data-testid="cleanup-save"
            disabled={!dirty}
            onClick={() => updateRouterCleanup(router.ip, { ...draft, lastRunMs: saved.lastRunMs })}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-6 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Check size={16} /> Save clean-up settings
          </button>
        </div>
      </div>
    </article>
  );
}
