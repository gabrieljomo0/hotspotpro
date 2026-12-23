"use client";

import { useState, type FormEvent } from "react";
import { Star } from "lucide-react";

import { useDashboard } from "../context/DashboardContext";
import { BusinessScopeBanner } from "./BusinessScopeBanner";

export function LoyaltySettingsPanel() {
  const {
    loyaltySettings,
    updateLoyaltySettings,
    loyaltyStrategy,
    updateLoyaltyStrategy,
    getLoyaltySettingsForBusiness,
    updateBusinessLoyaltySettings,
    businessLocations,
    packages,
    showToast,
  } = useDashboard();

  const [selectedBusinessId, setSelectedBusinessId] = useState(businessLocations[0]?.id ?? "");
  const [form, setForm] = useState(
    loyaltyStrategy === "per-business"
      ? getLoyaltySettingsForBusiness(selectedBusinessId)
      : loyaltySettings,
  );

  const saved = loyaltyStrategy === "per-business" ? getLoyaltySettingsForBusiness(selectedBusinessId) : loyaltySettings;
  const savedKey = JSON.stringify(saved);

  // Reload the form when the saved settings arrive or change, or another business is picked.
  const [shownKey, setShownKey] = useState(savedKey);
  if (shownKey !== savedKey) {
    setShownKey(savedKey);
    setForm(saved);
  }

  function save(updates: typeof form) {
    if (loyaltyStrategy === "per-business") {
      updateBusinessLoyaltySettings(selectedBusinessId, updates);
    } else {
      updateLoyaltySettings(updates);
    }
  }

  function handleToggle() {
    const nextEnabled = !form.enabled;
    if (nextEnabled && !form.rewardPackageName) {
      showToast("Choose the reward package first.");
      return;
    }
    const next = { ...form, enabled: nextEnabled };
    setForm(next);
    save(next);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    save({ ...form, pointsPerHourOnline: Math.max(1, form.pointsPerHourOnline || 1), pointsToVoucherThreshold: Math.max(1, form.pointsToVoucherThreshold || 1) });
  }

  return (
    <article className="rounded-2xl border border-line bg-surface p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)] md:p-8">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-600">
            <Star size={20} />
          </div>
          <div>
            <h3 className="text-lg font-bold text-ink">
              Loyalty Programme
            </h3>
            <p className="text-sm text-muted">
              Reward frequent WiFi users with points they can redeem for free
              vouchers.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleToggle}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
            form.enabled ? "bg-emerald-500" : "bg-line"
          }`}
          aria-pressed={form.enabled}
          aria-label="Toggle loyalty programme"
        >
          <span
            className={`absolute left-0 top-1 h-5 w-5 rounded-full bg-surface shadow transition-transform ${
              form.enabled ? "translate-x-6" : "translate-x-1"
            }`}
          />
        </button>
      </div>

      {businessLocations.length > 1 && (
        <div className="mt-6 rounded-xl border border-line-soft bg-surface p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-ink">Use the same loyalty programme for every business</p>
              <p className="text-xs text-muted">
                On — one set of rules for every business/site on the account. Off — each
                business can reward and redeem differently.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={loyaltyStrategy === "same"}
              aria-label="Same loyalty programme for every business"
              onClick={() => updateLoyaltyStrategy(loyaltyStrategy === "same" ? "per-business" : "same")}
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                loyaltyStrategy === "same" ? "bg-emerald-500" : "bg-line"
              }`}
            >
              <span
                className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-transform ${
                  loyaltyStrategy === "same" ? "translate-x-5" : "translate-x-0.5"
                }`}
              />
            </button>
          </div>
        </div>
      )}

      {loyaltyStrategy === "per-business" && businessLocations.length > 1 && (
        <div className="mt-5">
          <BusinessScopeBanner
            businessLocations={businessLocations}
            selectedBusinessId={selectedBusinessId}
            onSelectBusiness={setSelectedBusinessId}
          />
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 grid gap-5 md:grid-cols-2">
        <label className="block">
          <span className="mb-2 block text-sm font-semibold text-ink-2">
            Points earned per hour online
          </span>
          <input
            type="number"
            min={1}
            value={form.pointsPerHourOnline}
            onChange={(event) =>
              setForm({
                ...form,
                pointsPerHourOnline: Number(event.target.value),
              })
            }
            className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
          />
        </label>

        <label className="block">
          <span className="mb-2 block text-sm font-semibold text-ink-2">
            Points needed to redeem a voucher
          </span>
          <input
            type="number"
            min={1}
            value={form.pointsToVoucherThreshold}
            onChange={(event) =>
              setForm({
                ...form,
                pointsToVoucherThreshold: Number(event.target.value),
              })
            }
            className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
          />
        </label>

        <label className="block md:col-span-2">
          <span className="mb-2 block text-sm font-semibold text-ink-2">
            Reward package
          </span>
          <select
            value={form.rewardPackageName}
            onChange={(event) =>
              setForm({ ...form, rewardPackageName: event.target.value })
            }
            className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus"
          >
            <option value="">Choose the free package</option>
            {packages.map((pkg) => (
              <option key={pkg.id} value={pkg.name}>
                {pkg.name}
              </option>
            ))}
          </select>
        </label>

        <div className="md:col-span-2">
          <button
            type="submit"
            className="rounded-xl bg-primary px-6 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover"
          >
            Save Loyalty Settings
          </button>
        </div>
      </form>
    </article>
  );
}
