"use client";

// Configuration → Mobile Money: how customers pay for packages on the captive portal.
// The same setup as Settings → Payments (both open this panel).

import { PaymentSettingsPanel } from "@/components/dashboard/settings/PaymentSettingsPanel";
import { BackLink } from "@/components/dashboard/shared/BackLink";

export default function MobileMoneyPage() {
  return (
    <section className="w-full">
      <BackLink />
      <h2 className="mb-1 text-3xl font-bold tracking-tight md:text-4xl">Mobile Money</h2>
      <p className="mb-6 text-sm text-muted md:text-base">Let customers pay for packages with mobile money on your Wi-Fi login page.</p>
      <PaymentSettingsPanel />
    </section>
  );
}
