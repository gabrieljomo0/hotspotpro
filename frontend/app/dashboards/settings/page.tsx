"use client";

// Settings → General: your business details (with where they show), country and money, and starting over.
// Features set elsewhere (routers, PPPoE, mobile money, agents) are changed only in those places.

import { SettingsTabs } from "@/components/dashboard/settings/SettingsTabs";
import { BusinessDetailsCard } from "@/components/dashboard/settings/BusinessDetailsCard";
import { CurrencySettingsPanel } from "@/components/dashboard/settings/CurrencySettingsPanel";
import { RegionSettingsPanel } from "@/components/dashboard/settings/RegionSettingsPanel";
import { StartOverPanel } from "@/components/dashboard/settings/StartOverPanel";

export default function SettingsPage() {
  return (
    <section className="w-full">
      <SettingsTabs activeTab="general">
        <div className="space-y-6 [&>*]:!mt-0">
          <BusinessDetailsCard />
          <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
            <RegionSettingsPanel />
            <CurrencySettingsPanel />
          </div>
          <StartOverPanel />
        </div>
      </SettingsTabs>
    </section>
  );
}
