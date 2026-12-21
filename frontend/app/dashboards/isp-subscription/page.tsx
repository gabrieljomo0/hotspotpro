"use client";

// ISP Subscription: the business pays its Starlink (or other internet) bill through HotspotPro with MoMo
// or a card, gets reminders before it is due, or lets it renew by itself.

import { IspSubscriptions } from "@/components/isp/IspSubscriptions";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";

export default function IspSubscriptionPage() {
  return (
    <section className="w-full max-w-5xl">
      <h2 className="mb-6 flex items-center gap-2 text-3xl font-bold tracking-tight md:text-4xl">
        ISP Subscription
        <InfoTip label="About ISP Subscription">
          Pay your Starlink here with Mobile Money (MTN, Telecel, AirtelTigo) or a card. HotspotPro pays Starlink for you and texts you when it is done.
          You get a reminder before each bill, and with Renew automatically we charge the same card or wallet again 2 days before. A small service fee is added.
        </InfoTip>
      </h2>
      <IspSubscriptions business returnPath="/dashboards/isp-subscription" />
    </section>
  );
}
