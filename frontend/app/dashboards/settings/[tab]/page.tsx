"use client";

import { use, useEffect } from "react";
import { useRouter } from "next/navigation";

import { SettingsTabs } from "@/components/dashboard/settings/SettingsTabs";
import { LoyaltySettingsPanel } from "@/components/dashboard/settings/LoyaltySettingsPanel";
import { RunningOutSettingsPanel } from "@/components/dashboard/settings/RunningOutSettingsPanel";
import { PaymentSettingsPanel } from "@/components/dashboard/settings/PaymentSettingsPanel";
import { SecuritySettingsPanel } from "@/components/dashboard/settings/SecuritySettingsPanel";
import { WebAddressCard } from "@/components/dashboard/settings/WebAddressCard";
import { NotificationsSettingsPanel } from "@/components/dashboard/settings/NotificationsSettingsPanel";
import { BuyerSmsCard } from "@/components/dashboard/settings/BuyerSmsCard";
import { OwnerTextsCard } from "@/components/dashboard/settings/OwnerTextsCard";
import { AlertsSettingsPanel } from "@/components/dashboard/settings/AlertsSettingsPanel";
import { VoucherCleanupSettingsPanel } from "@/components/dashboard/settings/VoucherCleanupSettingsPanel";
import { SmsSettingsPanel } from "@/components/dashboard/settings/SmsSettingsPanel";
import { SenderNamesCard } from "@/components/dashboard/settings/SenderNamesCard";
import { WhatsAppGroupsCard } from "@/components/community/Community";
import { SiteBlockingOverview } from "@/components/dashboard/settings/SiteBlockingPanel";
import { AdvertsPanel } from "@/components/dashboard/settings/AdvertsPanel";
import { InstallerSupportPanel } from "@/components/dashboard/settings/InstallerSupportPanel";


export default function SettingsTabPage({
  params,
}: {
  params: Promise<{ tab: string }>;
}) {
  const { tab } = use(params);

  return (
    <section className="w-full">
      <SettingsTabs activeTab={tab}>
      {tab === "loyalty" ? (
        <LoyaltySettingsPanel />
      ) : tab === "running-out" ? (
        <>
          <h3 className="mb-3 text-lg font-bold text-ink">When a customer is running out</h3>
          <RunningOutSettingsPanel />
        </>
      ) : tab === "payments" ? (
        <PaymentSettingsPanel />
      ) : tab === "security" ? (
        <SecuritySettingsPanel />
      ) : tab === "sites" ? (
        <WebAddressCard />
      ) : tab === "sms" || tab === "alerts" || tab === "whatsapp" ? (
        <SmsSettingsPanel
          middle={
            <>
              <BuyerSmsCard />
              <NotificationsSettingsPanel />
              <OwnerTextsCard />
              <AlertsSettingsPanel />
              <SenderNamesCard />
              <WhatsAppGroupsCard />
            </>
          }
        />
      ) : tab === "site-blocking" ? (
        <SiteBlockingOverview />
      ) : tab === "adverts" ? (
        <AdvertsPanel />
      ) : tab === "support-access" ? (
        <InstallerSupportPanel />
      ) : tab === "voucher-cleanup" ? (
        <VoucherCleanupSettingsPanel />
      ) : (
        <BackToSettings />
      )}
      </SettingsTabs>
    </section>
  );
}

/** An old or mistyped Settings address: go to Settings instead of showing an empty page. */
function BackToSettings() {
  const router = useRouter();
  useEffect(() => router.replace("/dashboards/settings"), [router]);
  return null;
}
