import type { Metadata } from "next";

import { LegalPage, LegalSection } from "@/components/site/LegalPage";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy">
      <p className="mt-6 text-[15px] leading-relaxed text-ink-2">
        HotspotPro is a billing and management system for WiFi hotspot businesses. This policy explains what
        information we collect, why, and the choices you have. HotspotPro is run by Great PJ Enterprise, based in Ghana, so we
        process personal data in line with Ghana&apos;s Data Protection Act, 2012 (Act 843). Each hotspot business is also
        responsible for following the data protection law of its own country.
      </p>

      <LegalSection title="Who this covers">
        <p>
          <strong>Business owners and their staff</strong> who create a HotspotPro account, and <strong>WiFi customers</strong>{" "}
          who buy access on a hotspot run with HotspotPro. For WiFi customers, the hotspot business is responsible for
          its own customers&apos; data; HotspotPro processes that data on the business&apos;s behalf.
        </p>
      </LegalSection>

      <LegalSection title="What we collect">
        <ul className="list-disc space-y-1 pl-5">
          <li>Account details: name, business name, email address, phone and WhatsApp number, and a scrambled (hashed) password. We never store your password in readable form.</li>
          <li>Business data you add: routers, packages, vouchers, agents, sales and settings.</li>
          <li>WiFi customer data: phone number used to pay, email if they typed one, device (MAC) address, the package bought, and when and how much it was used.</li>
          <li>When you ask for a hotspot estimate or order from the shop: your name, phone number, place and, only if you press &quot;Use my location&quot;, your phone&apos;s location. We use it to prepare the estimate and to reach you.</li>
          <li>Payment records: amount, reference and status. Card and Mobile Money details are handled by the payment provider (Paystack or Hubtel); we do not see or store full card numbers or Mobile Money PINs.</li>
          <li>Technical data: IP address, browser type and sign-in times, used to keep accounts secure.</li>
        </ul>
      </LegalSection>

      <LegalSection title="How we use it">
        <ul className="list-disc space-y-1 pl-5">
          <li>To run the service: sign you in, connect your routers, sell vouchers and give customers internet access.</li>
          <li>To take payments for subscriptions and for WiFi packages.</li>
          <li>To send messages you ask for or need: sign-in links, password resets, receipts, alerts and voucher codes by SMS, email or WhatsApp. Offers go only to WiFi customers who ticked that they want them.</li>
          <li>To help you when you ask for support, and to prevent fraud and abuse.</li>
        </ul>
        <p>We do not sell personal data or give it to advertisers.</p>
      </LegalSection>

      <LegalSection title="Who we share it with">
        <p>Only with services that help us run HotspotPro, and only what they need:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Payment providers: Paystack and Hubtel.</li>
          <li>Message providers: SMS gateways, email delivery and WhatsApp providers.</li>
          <li>Hosting providers that store and serve the system.</li>
        </ul>
        <p>We may also share data when the law requires it.</p>
      </LegalSection>

      <LegalSection title="How long we keep it">
        <p>
          Account and business data is kept while your account is active. Payment records are kept as long as tax and
          accounting rules require. When you close your account we delete or anonymise your data, except what we must keep by law.
        </p>
      </LegalSection>

      <LegalSection title="Your rights">
        <p>
          You can ask to see the personal data we hold about you, correct it, or have it deleted. WiFi customers should first
          contact the hotspot business they bought from. You can also complain to the data protection authority in your country (in Ghana, the Data Protection Commission).
        </p>
      </LegalSection>

      <LegalSection title="Security">
        <p>
          Connections are encrypted (HTTPS), passwords are hashed, and access to each business&apos;s data is limited to that
          business and the people it allows. No system is perfectly secure, so please keep your password private.
        </p>
      </LegalSection>

      <LegalSection title="Changes">
        <p>If we change this policy we will update the date above, and tell account owners about important changes.</p>
      </LegalSection>
    </LegalPage>
  );
}
