"use client";

// The "Ads & Free Trial" sub-tab: whether ads are shown, and the full
// free-trial experience (button text, limits, mode, cooldown, etc).

import type { ChangeEvent } from "react";
import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type { CaptivePortalConfig } from "@/components/dashboard/shared/types";
import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { ToggleRow, Field, inputClass, textareaClass } from "@/components/dashboard/settings/SettingsFormControls";

export function AdsFreeTrialTab({
  router,
  form,
  set,
  onImageUpload,
}: {
  router: Pick<RouterInfo, "name">;
  form: CaptivePortalConfig;
  set: <K extends keyof CaptivePortalConfig>(key: K, value: CaptivePortalConfig[K]) => void;
  onImageUpload: (event: ChangeEvent<HTMLInputElement>, field: "adImageDataUrl") => void;
}) {
  const trialPackage = useDashboard().packages.find((p) => p.freeTrial && p.status === "Active");
  return (
    <>
      <article className="rounded-2xl border border-line bg-surface p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)] md:p-8">
        <h3 className="text-lg font-bold text-link">Advertisements</h3>
        <p className="mb-4 text-sm text-muted">
          Control advertising shown on {router.name.split(" (")[0]}&apos;s captive portal.
        </p>
        <ToggleRow
          title="Enable advertisements"
          checked={form.adsEnabled}
          onChange={() => set("adsEnabled", !form.adsEnabled)}
        />
        {form.adsEnabled && (
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <Field label="Words" hint="Shown on the login page. Up to 160 letters.">
              <input data-testid="ad-text" value={form.adText ?? ""} maxLength={160} onChange={(e) => set("adText", e.target.value)} placeholder="e.g. 10% off at Ama's Shop today" className={inputClass} />
            </Field>
            <div>
              <span className="mb-2 block text-sm font-semibold text-ink-2">Picture</span>
              {form.adImageDataUrl ? (
                <div className="flex items-center gap-3">
                  <img src={form.adImageDataUrl} alt="Advert" className="h-16 w-28 rounded-lg object-cover" />
                  <button type="button" onClick={() => set("adImageDataUrl", "")} className="text-sm font-semibold text-red-600 hover:underline">Remove</button>
                </div>
              ) : (
                <input type="file" accept="image/*" aria-label="Advert picture" data-testid="ad-image" onChange={(e) => onImageUpload(e, "adImageDataUrl")} className="block w-full text-sm" />
              )}
            </div>
          </div>
        )}
      </article>

      <article className="mt-5 rounded-2xl border border-line bg-surface p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)] md:p-8">
        <h3 className="text-lg font-bold text-link">Free Trial</h3>
        <p className="mb-6 text-sm text-muted">
          Configure the captive portal free-trial experience and limits.
        </p>

        <div className="grid gap-5 md:grid-cols-2">
          <ToggleRow title="Enable free trial" checked={form.freeTrialEnabled} onChange={() => set("freeTrialEnabled", !form.freeTrialEnabled)} />
          <ToggleRow
            title="Show the package list"
            checked={form.showPackages}
            onChange={() => set("showPackages", !form.showPackages)}
          />
        </div>

        {form.freeTrialEnabled && (
          <p className="mt-4 text-sm text-muted" data-testid="trial-package">
            {trialPackage ? (
              <>Customers get &ldquo;{trialPackage.name}&rdquo;.{form.freeTrialMode === "Phone verification" && " The code is texted, so SMS must be on (Settings → SMS)."}</>
            ) : (
              <span className="font-semibold text-amber-700">The button does not show yet: first make a package with Free trial switched on.</span>
            )}
          </p>
        )}
        {form.freeTrialEnabled && (
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <Field label="Button text">
              <input
                value={form.freeTrialButtonText}
                onChange={(e) => set("freeTrialButtonText", e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Trials per device">
              <input
                type="number"
                min={1}
                value={form.freeTrialsPerDevice}
                onChange={(e) => set("freeTrialsPerDevice", Number(e.target.value))}
                className={inputClass}
              />
            </Field>
            <Field label="Free trial mode">
              <select
                value={form.freeTrialMode}
                onChange={(e) => set("freeTrialMode", e.target.value as CaptivePortalConfig["freeTrialMode"])}
                className={inputClass}
              >
                <option>One click</option>
                <option>Phone verification</option>
              </select>
            </Field>
            <Field label="Button position">
              <select
                value={form.freeTrialButtonPosition}
                onChange={(e) => set("freeTrialButtonPosition", e.target.value as CaptivePortalConfig["freeTrialButtonPosition"])}
                className={inputClass}
              >
                <option>Top</option>
                <option>Bottom</option>
              </select>
            </Field>
            <div className="md:col-span-2">
              <ToggleRow
                title="Allow a trial again after 24 hours"
                checked={form.freeTrialCooldownEnabled}
                onChange={() => set("freeTrialCooldownEnabled", !form.freeTrialCooldownEnabled)}
              />
            </div>
            <div className="md:col-span-2">
              <Field label="Permanent-block message">
                <textarea
                  value={form.freeTrialBlockMessage}
                  onChange={(e) => set("freeTrialBlockMessage", e.target.value)}
                  rows={2}
                  className={textareaClass}
                />
              </Field>
            </div>
          </div>
        )}
      </article>
    </>
  );
}
