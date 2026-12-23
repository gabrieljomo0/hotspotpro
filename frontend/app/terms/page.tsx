import type { Metadata } from "next";
import Link from "next/link";

import { LegalPage, LegalSection } from "@/components/site/LegalPage";

export const metadata: Metadata = { title: "Terms of Service | HotspotPro" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service">
      <p className="mt-6 text-[15px] leading-relaxed text-ink-2">
        These terms apply when you create a HotspotPro account or use HotspotPro to run a WiFi hotspot business.
        By creating an account you agree to them.
      </p>

      <LegalSection title="The service">
        <p>
          HotspotPro lets you manage MikroTik routers, sell WiFi vouchers and packages, take payments, and manage agents and
          customers. You need your own compatible router and internet connection.
        </p>
      </LegalSection>

      <LegalSection title="Your account">
        <ul className="list-disc space-y-1 pl-5">
          <li>Give correct details and keep your password private. You are responsible for what happens in your account, including actions by staff and agents you add.</li>
          <li>Tell us straight away if you think someone else has used your account.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Free trial, subscription and payment">
        <ul className="list-disc space-y-1 pl-5">
          <li>New accounts start with a free trial. After that you pay HotspotPro in one of the ways shown in your dashboard: a share of your voucher sales, paid after each 30 days, or, where offered, a flat fee for each router, paid in advance.</li>
          <li>The SMS service, remote access, load balancing and your own &quot;Powered by&quot; can have their own price, shown in your dashboard before you pay. One-time extras are paid once and stay with your account.</li>
          <li>If you turn on automatic renewal, your saved card or Mobile Money wallet is charged when a bill is due. You can turn it off at any time in Settings → Subscription.</li>
          <li>When a payment is due you have 7 days to pay. After that your captive portal is deactivated until you pay; your data is kept.</li>
          <li>Payments already made are not refunded, except where the law requires it or we made a billing error.</li>
          <li>We may change prices; we will tell you before a new price applies to your next renewal.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Your customers and your business">
        <ul className="list-disc space-y-1 pl-5">
          <li>You set your own prices and are responsible for the WiFi service you sell, for your customers, and for following the laws that apply to your business, including telecom, tax and data protection rules.</li>
          <li>Money your customers pay through your own payment gateway (for example Hubtel) goes to your account with that provider. HotspotPro does not hold it.</li>
          <li>You are responsible for your customers&apos; personal data and must tell them how you use it. See our <Link className="underline" href="/privacy">Privacy Policy</Link>.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Acceptable use">
        <p>Do not use HotspotPro to break the law, send spam, attack other systems, or to try to access another business&apos;s data. We may suspend accounts that do.</p>
      </LegalSection>

      <LegalSection title="Availability">
        <p>
          We work to keep HotspotPro running at all times but cannot promise it will never be interrupted. Routers keep
          serving customers who are already connected during short outages.
        </p>
      </LegalSection>

      <LegalSection title="Liability">
        <p>
          HotspotPro is provided &quot;as is&quot;. As far as the law allows, we are not liable for lost profits or indirect losses, and
          our total liability is limited to the subscription fees you paid in the 3 months before the claim.
        </p>
      </LegalSection>

      <LegalSection title="Ending your account">
        <p>You can stop using HotspotPro at any time. We may end or suspend an account that breaks these terms or is not paid.</p>
      </LegalSection>

      <LegalSection title="Changes and law">
        <p>We may update these terms and will update the date above when we do. HotspotPro is run by Great PJ Enterprise, based in Ghana, and these terms are governed by the laws of Ghana. You must also follow the laws of the country where you run your hotspot business.</p>
      </LegalSection>
    </LegalPage>
  );
}
