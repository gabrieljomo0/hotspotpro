"use client";

import { SettingsTabs } from "@/components/dashboard/settings/SettingsTabs";
import { BrandingForm } from "@/components/dashboard/settings/BrandingForm";
import { FeatureLocationsCard } from "@/components/dashboard/settings/FeatureLocationsCard";
import { CommissionSettingsPanel } from "@/components/dashboard/settings/CommissionSettingsPanel";
import { CurrencySettingsPanel } from "@/components/dashboard/settings/CurrencySettingsPanel";
import { RegionSettingsPanel } from "@/components/dashboard/settings/RegionSettingsPanel";
import { ResetDemoDataPanel } from "@/components/dashboard/settings/ResetDemoDataPanel";

export default function SettingsPage() {
  return (
    <section className="w-full">
      <SettingsTabs activeTab="general">
        <div className="space-y-6 [&>*]:!mt-0">
          <BrandingForm />
          <RegionSettingsPanel />
          <CurrencySettingsPanel />
          <CommissionSettingsPanel />
          <FeatureLocationsCard />
          <ResetDemoDataPanel />
        </div>
      </SettingsTabs>
    </section>
  );
}
