"use client";

// Settings → General: your business details (with where they show), country and money, where each feature is
// switched on, and starting over.

import { SettingsTabs } from "@/components/dashboard/settings/SettingsTabs";
import { BusinessDetailsCard } from "@/components/dashboard/settings/BusinessDetailsCard";
import { FeatureLocationsCard } from "@/components/dashboard/settings/FeatureLocationsCard";
import { CurrencySettingsPanel } from "@/components/dashboard/settings/CurrencySettingsPanel";
import { RegionSettingsPanel } from "@/components/dashboard/settings/RegionSettingsPanel";
import { ResetDemoDataPanel } from "@/components/dashboard/settings/ResetDemoDataPanel";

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
          <FeatureLocationsCard />
          <ResetDemoDataPanel />
        </div>
      </SettingsTabs>
    </section>
  );
}
