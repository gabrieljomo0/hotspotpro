"use client";

// The "Customer Experience" sub-tab: a set of toggles controlling what
// shows up on the customer's login page, plus a few related text fields.

import type { CaptivePortalConfig } from "@/components/dashboard/shared/types";
import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { ToggleRow, Field, inputClass, textareaClass } from "@/components/dashboard/settings/SettingsFormControls";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";

export function CustomerExperienceTab({
  router,
  form,
  set,
}: {
  router: Pick<RouterInfo, "name">;
  form: CaptivePortalConfig;
  set: <K extends keyof CaptivePortalConfig>(key: K, value: CaptivePortalConfig[K]) => void;
}) {
  return (
    <article className="rounded-2xl border border-line bg-surface p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)] md:p-8">
      <h3 className="text-lg font-bold text-link">Customer Experience</h3>
      <p className="mb-6 text-sm text-muted">
        Control what customers can see and do on {router.name.split(" (")[0]}&apos;s captive portal.
      </p>
      <div className="grid gap-5 md:grid-cols-2">
        <ToggleRow title="Show packages" checked={form.showPackages} onChange={() => set("showPackages", !form.showPackages)} />
        <ToggleRow title="Allow online purchases" hint="Customers can buy a voucher on this page: a Buy button on each package and a 'Buy voucher online' link." checked={form.allowOnlinePurchases} onChange={() => set("allowOnlinePurchases", !form.allowOnlinePurchases)} />
        <ToggleRow title="Show package device limits" checked={form.showPackageDeviceLimits} onChange={() => set("showPackageDeviceLimits", !form.showPackageDeviceLimits)} />
        <ToggleRow
          title="Show package time"
          hint='Prints how long each package lasts under its name, e.g. "1 Hour".'
          checked={form.showPackageTime}
          onChange={() => set("showPackageTime", !form.showPackageTime)}
        />
        <ToggleRow title="Show device MAC" checked={form.showDeviceMac} onChange={() => set("showDeviceMac", !form.showDeviceMac)} />
        <ToggleRow title="Buy for TV or another device" checked={form.buyForOtherDevice} onChange={() => set("buyForOtherDevice", !form.buyForOtherDevice)} />
        <ToggleRow title="Show feedback button" checked={form.showFeedbackButton} onChange={() => set("showFeedbackButton", !form.showFeedbackButton)} />
        <ToggleRow
          title="Apply to be an agent"
          hint="Shows the agent application link on this login page."
          checked={form.showResellerApplication}
          onChange={() => set("showResellerApplication", !form.showResellerApplication)}
        />
      </div>

      <h4 className="mt-8 flex items-center gap-1.5 text-base font-bold text-link">
        After &quot;Login successful&quot;
        <InfoTip>The page a customer sees right after the voucher works. The login button&apos;s own words (Log In, Connect, …) are under Design → Words on the page. Routers get changes at their next check-in.</InfoTip>
      </h4>
      <div className="mt-3 grid gap-5 md:grid-cols-2">
        <Field label="Main button words" hint='Empty = "Go online". It opens the address below.'>
          <input
            data-testid="success-browse-text"
            value={form.successBrowseText ?? ""}
            maxLength={24}
            onChange={(e) => set("successBrowseText", e.target.value)}
            placeholder="Go online"
            className={inputClass}
          />
        </Field>
        <Field label="Main button opens" hint="Empty = Google, so customers see they are online.">
          <input
            value={form.redirectUrlAfterLogin}
            onChange={(e) => set("redirectUrlAfterLogin", e.target.value)}
            placeholder="https://www.google.com"
            className={inputClass}
          />
        </Field>
        <Field label="Close by itself" hint="Shows Login successful for a few seconds, then goes online by itself.">
          <select
            data-testid="success-auto-close"
            value={String(form.successAutoCloseSeconds ?? 0)}
            onChange={(e) => set("successAutoCloseSeconds", Number(e.target.value))}
            className={inputClass}
          >
            <option value="0">Off: stays until they tap</option>
            <option value="3">After 3 seconds</option>
            <option value="5">After 5 seconds</option>
            <option value="10">After 10 seconds</option>
            <option value="15">After 15 seconds</option>
          </select>
        </Field>
        <div />
        <ToggleRow
          title="Show package, time and data left"
          hint="The voucher's time and data left, and a button to its details page."
          checked={form.successShowDetails ?? true}
          onChange={() => set("successShowDetails", !(form.successShowDetails ?? true))}
        />
        <ToggleRow
          title="Show Log out button"
          hint="Off by default, so customers do not sign out by mistake."
          checked={form.successShowLogout ?? false}
          onChange={() => set("successShowLogout", !(form.successShowLogout ?? false))}
        />
      </div>

      <div className="mt-8 grid gap-5 md:grid-cols-2">
        <Field label="Phone collection on voucher activation" required>
          <select
            value={form.phoneCollectionOnActivation}
            onChange={(e) => set("phoneCollectionOnActivation", e.target.value as CaptivePortalConfig["phoneCollectionOnActivation"])}
            className={inputClass}
          >
            <option>Off</option>
            <option>Optional</option>
            <option>Required</option>
          </select>
        </Field>
      </div>

      <div className="mt-5">
        <Field label="Physical voucher location">
          <textarea
            value={form.physicalVoucherLocation}
            onChange={(e) => set("physicalVoucherLocation", e.target.value)}
            placeholder="e.g., Buy vouchers at the reception desk"
            rows={2}
            className={textareaClass}
          />
        </Field>
      </div>
    </article>
  );
}
