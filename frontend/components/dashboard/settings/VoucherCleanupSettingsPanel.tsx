"use client";

// Lets admin set, once, how long Used/Expired vouchers stick around
// before being cleared automatically — an account-wide default, with an
// optional override per router. A voucher generated afterwards just
// picks up whichever policy applies to its router; nothing needs to be
// set again when creating a voucher. Clicking "Done" saves the policy
// AND runs a cleanup pass immediately, rather than waiting for the next
// scheduled background check.

import { useState } from "react";
import { Trash2, RotateCcw } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";

// Saved when you leave the box, so a half-typed number never clears vouchers.
const days = (typed: string) => Math.max(1, Math.round(Number(typed)) || 90);

export function VoucherCleanupSettingsPanel() {
  const {
    defaultVoucherCleanupPolicy,
    updateDefaultVoucherCleanupPolicy,
    routerVoucherCleanupPolicies,
    updateRouterVoucherCleanupPolicy,
    clearRouterVoucherCleanupOverride,
    runVoucherCleanup,
    routers,
    showToast,
  } = useDashboard();

  const [selectedRouterIp, setSelectedRouterIp] = useState(routers[0]?.ip ?? "");
  const routerOverride = routerVoucherCleanupPolicies[selectedRouterIp];
  const effectiveForRouter = routerOverride ?? defaultVoucherCleanupPolicy;

  async function handleDone() {
    const removed = await runVoucherCleanup();
    if (removed === null) return;
    showToast(
      removed > 0
        ? `Policy saved — cleared ${removed} voucher(s) that already qualified.`
        : "Policy saved. It will keep running automatically from now on.",
    );
  }

  return (
    <article className="rounded-2xl border border-line bg-surface p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)] md:p-8">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-red-100 text-red-600">
          <Trash2 size={20} />
        </div>
        <div>
          <h3 className="text-lg font-bold text-ink">Voucher Cleanup</h3>
          <p className="text-sm text-muted">
            Set once, applies automatically. Used and Expired vouchers older
            than this are cleared out on their own. Their sales stay in your
            reports.
          </p>
        </div>
      </div>

      <article className="mb-5 rounded-xl border border-line-soft bg-surface p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="text-sm font-bold text-ink">Account-wide default</p>
          <button
            type="button"
            role="switch"
            aria-checked={defaultVoucherCleanupPolicy.enabled}
            aria-label="Clear old vouchers"
            onClick={() => updateDefaultVoucherCleanupPolicy({ enabled: !defaultVoucherCleanupPolicy.enabled })}
            className={`relative h-6 w-11 shrink-0 rounded-full transition ${
              defaultVoucherCleanupPolicy.enabled ? "bg-emerald-500" : "bg-line"
            }`}
          >
            <span
              className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-transform ${
                defaultVoucherCleanupPolicy.enabled ? "translate-x-5" : "translate-x-0.5"
              }`}
            />
          </button>
        </div>
        {defaultVoucherCleanupPolicy.enabled && (
          <label className="flex items-center gap-2 text-sm text-ink-2">
            Clear used/expired vouchers after
            <input
              type="number"
              min={1}
              key={defaultVoucherCleanupPolicy.clearAfterDays}
              defaultValue={defaultVoucherCleanupPolicy.clearAfterDays}
              onBlur={(event) => updateDefaultVoucherCleanupPolicy({ clearAfterDays: days(event.target.value) })}
              className="h-9 w-20 rounded-lg border border-line bg-surface px-2 text-center text-sm outline-none focus:border-focus"
            />
            days
          </label>
        )}
      </article>

      {routers.length > 0 && (
        <article className="mb-6 rounded-xl border border-line-soft p-4">
          <p className="mb-3 text-sm font-bold text-ink">Override for a specific router</p>
          <select
            value={selectedRouterIp}
            onChange={(event) => setSelectedRouterIp(event.target.value)}
            className="mb-3 h-10 w-full max-w-sm rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
          >
            {routers.map((r) => (
              <option key={r.ip} value={r.ip}>{r.name}</option>
            ))}
          </select>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              role="switch"
              aria-checked={effectiveForRouter.enabled}
              aria-label="Clear old vouchers on this router"
              onClick={() =>
                updateRouterVoucherCleanupPolicy(selectedRouterIp, { enabled: !effectiveForRouter.enabled })
              }
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                effectiveForRouter.enabled ? "bg-emerald-500" : "bg-line"
              }`}
            >
              <span
                className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-transform ${
                  effectiveForRouter.enabled ? "translate-x-5" : "translate-x-0.5"
                }`}
              />
            </button>

            {effectiveForRouter.enabled && (
              <label className="flex items-center gap-2 text-sm text-ink-2">
                Clear after
                <input
                  type="number"
                  min={1}
                  key={`${selectedRouterIp}-${effectiveForRouter.clearAfterDays}`}
                  defaultValue={effectiveForRouter.clearAfterDays}
                  onBlur={(event) => updateRouterVoucherCleanupPolicy(selectedRouterIp, { clearAfterDays: days(event.target.value) })}
                  className="h-9 w-20 rounded-lg border border-line bg-surface px-2 text-center text-sm outline-none focus:border-focus"
                />
                days
              </label>
            )}

            {routerOverride && (
              <button
                type="button"
                onClick={() => clearRouterVoucherCleanupOverride(selectedRouterIp)}
                className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-ink hover:underline"
              >
                <RotateCcw size={12} /> Use default
              </button>
            )}
          </div>
          <p className="mt-2 text-xs text-faint">
            {routerOverride ? "This router has its own override." : "This router currently follows the account-wide default."}
          </p>
        </article>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleDone}
          className="rounded-xl bg-primary px-6 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover"
        >
          Done
        </button>
      </div>
    </article>
  );
}
