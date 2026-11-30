"use client";

// The "Network" sub-tab under a router's Hotspot section: the one place for this router's Wi-Fi.
// The network name is saved with the portal settings; password and Wi-Fi on/off come from the
// Wi-Fi card. Speed, time and data limits come from packages and the main hotspot settings.
// `form`/`set` are passed down from the parent panel, which owns all the
// actual data — this component just renders the fields for this one tab.

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import type { CaptivePortalConfig } from "@/components/dashboard/shared/types";
import type { RouterInfo } from "@/components/dashboard/data/dashboard-data";
import { Field, inputClass } from "@/components/dashboard/settings/SettingsFormControls";
import { RouterWifiCard } from "@/components/dashboard/routers/detail/RouterWifiCard";

export function NetworkTab({
  router,
  form,
  set,
  masterSsid = false,
}: {
  // true when these values are the account-wide master ones: the SSID then
  // comes from the form, not from the account-wide hotspot SSID.
  masterSsid?: boolean;
  router: Pick<RouterInfo, "name"> & Partial<RouterInfo>;
  form: CaptivePortalConfig;
  set: <K extends keyof CaptivePortalConfig>(key: K, value: CaptivePortalConfig[K]) => void;
}) {
  const { hotspotSettings, updateHotspotSettings } = useDashboard();
  const sharedSsid = hotspotSettings.ssidStrategy === "same" && !masterSsid;
  const realRouter = !masterSsid && typeof router.ip === "string" && router.ip.length > 0;

  const ssidField = (
      <Field
          label="Network name (SSID)"
          hint={
            sharedSsid
              ? "The WiFi name is set account-wide in Settings → Hotspot."
              : "The WiFi name customers see. This router's own Wi-Fi; APs on its ports keep their own name."
          }
        >
          <input
            value={sharedSsid ? hotspotSettings.ssid : form.ssid}
            onChange={(e) =>
              sharedSsid
                ? updateHotspotSettings({ ssid: e.target.value })
                : set("ssid", e.target.value)
            }
            className={inputClass}
          />
        </Field>
  );

  // One card: the Wi-Fi name, password and Wi-Fi on/off together.
  if (realRouter) {
    return (
      <RouterWifiCard
        router={router as RouterInfo}
        ssidField={ssidField}
        note={`The Wi-Fi customers join on ${router.name.split(" (")[0]}. Speed, time and data come from each package.`}
      />
    );
  }
  return (
    <article className="rounded-2xl border border-[#e6e6e6] bg-white p-6 shadow-[0_8px_24px_rgba(26,26,26,0.06)] md:p-8">
      <h3 className="text-lg font-bold text-[#2563eb]">Wi-Fi network</h3>
      <p className="mb-6 text-sm text-[#737373]">The Wi-Fi name every router uses while the master settings are on.</p>
      {ssidField}
    </article>
  );
}
