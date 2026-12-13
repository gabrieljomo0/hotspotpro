"use client";

import { use } from "react";

import { SettingsTabs } from "@/components/dashboard/settings/SettingsTabs";
import { SettingsComingSoon } from "@/components/dashboard/settings/SettingsComingSoon";
import { LoyaltySettingsPanel } from "@/components/dashboard/settings/LoyaltySettingsPanel";
import { HotspotPolicySettingsPanel } from "@/components/dashboard/settings/HotspotPolicySettingsPanel";
import { PaymentSettingsPanel } from "@/components/dashboard/settings/PaymentSettingsPanel";
import { SecuritySettingsPanel } from "@/components/dashboard/settings/SecuritySettingsPanel";
import { WebAddressCard } from "@/components/dashboard/settings/WebAddressCard";
import { SitesSettingsPanel } from "@/components/dashboard/settings/SitesSettingsPanel";
import { NotificationsSettingsPanel } from "@/components/dashboard/settings/NotificationsSettingsPanel";
import { CaptivePortalSettingsPanel } from "@/components/dashboard/settings/CaptivePortalSettingsPanel";
import { AlertsSettingsPanel } from "@/components/dashboard/settings/AlertsSettingsPanel";
import { VoucherCleanupSettingsPanel } from "@/components/dashboard/settings/VoucherCleanupSettingsPanel";
import { SmsSettingsPanel } from "@/components/dashboard/settings/SmsSettingsPanel";
import { SenderNamesCard } from "@/components/dashboard/settings/SenderNamesCard";
import { WhatsAppSettingsPanel } from "@/components/dashboard/settings/WhatsAppSettingsPanel";
import { WhatsAppGroupsCard } from "@/components/community/Community";
import { InstallerSupportPanel } from "@/components/dashboard/settings/InstallerSupportPanel";

const TAB_LABELS: Record<string, string> = {
  payments: "Payments",
  hotspot: "Hotspot",
  "captive-portal": "Captive Portal",
  domain: "Domain",
  loyalty: "Loyalty Programme",
  sms: "SMS",
  whatsapp: "WhatsApp",
  notifications: "Notifications",
  security: "Security",
  sites: "Sites",
  alerts: "Alerts",
  "voucher-cleanup": "Voucher Cleanup",
  "support-access": "Support access",
};

export default function SettingsTabPage({
  params,
}: {
  params: Promise<{ tab: string }>;
}) {
  const { tab } = use(params);
  const label = TAB_LABELS[tab] ?? "This";

  return (
    <section className="w-full">
      <SettingsTabs activeTab={tab}>
      {tab === "loyalty" ? (
        <LoyaltySettingsPanel />
      ) : tab === "hotspot" ? (
        <HotspotPolicySettingsPanel />
      ) : tab === "payments" ? (
        <PaymentSettingsPanel />
      ) : tab === "security" ? (
        <SecuritySettingsPanel />
      ) : tab === "sites" ? (
        <>
          <WebAddressCard />
          <SitesSettingsPanel />
        </>
      ) : tab === "notifications" ? (
        <NotificationsSettingsPanel />
      ) : tab === "captive-portal" ? (
        <CaptivePortalSettingsPanel />
      ) : tab === "alerts" ? (
        <AlertsSettingsPanel />
      ) : tab === "whatsapp" ? (
        <>
          <SenderNamesCard />
          <WhatsAppSettingsPanel />
          <WhatsAppGroupsCard />
        </>
      ) : tab === "sms" ? (
        <>
          <SenderNamesCard />
          <SmsSettingsPanel />
        </>
      ) : tab === "support-access" ? (
        <InstallerSupportPanel />
      ) : tab === "voucher-cleanup" ? (
        <VoucherCleanupSettingsPanel />
      ) : (
        <SettingsComingSoon tabLabel={label} />
      )}
      </SettingsTabs>
    </section>
  );
}
