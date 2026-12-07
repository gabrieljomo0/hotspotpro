"use client";

// Settings → Hotspot: account-wide hotspot rules (the same "Main hotspot settings" shown on each
// router's Hotspot tab), plus the master portal switch. Per-router Wi-Fi and portal design live on
// the router's own Hotspot / Captive Portal tabs.

import { MainHotspotSettings } from "./MainHotspotSettings";
import { MasterPortalSettings } from "./MasterPortalSettings";

export function HotspotPolicySettingsPanel() {
  return (
    <div className="space-y-6">
      <p className="rounded-xl border border-blue-200 bg-surface px-4 py-3 text-xs text-blue-800">
        These rules apply to every router. Wi-Fi names, portal templates and colours are set per router under{" "}
        <strong>Configuration → Routers → (router) → Hotspot / Captive Portal</strong>.
      </p>
      <MasterPortalSettings section="hotspot" />
      <MainHotspotSettings />
    </div>
  );
}
