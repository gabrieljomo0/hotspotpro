"use client";

// Settings → Hotspot: account-wide rules that add to each router's own settings (voucher codes,
// devices & sessions, agents, PPPoE sign-up, tethering). They never replace what a router has
// saved: Wi-Fi names, passwords and the portal design are set only on each router.

import { MainHotspotSettings } from "./MainHotspotSettings";
import { InfoTip } from "../shared/InfoTip";

export function HotspotPolicySettingsPanel() {
  return (
    <div className="space-y-6">
      <p className="flex items-center gap-2 text-sm text-muted">
        Rules shared by all routers.
        <InfoTip label="About these rules">
          These add to each router&apos;s own settings and never replace them. Wi-Fi name, password and the login page are
          set on each router under Configuration → Routers → (router) → Hotspot / Captive Portal.
        </InfoTip>
      </p>
      <MainHotspotSettings />
    </div>
  );
}
