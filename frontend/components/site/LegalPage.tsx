import Link from "next/link";
import type { ReactNode } from "react";
import { Wifi } from "lucide-react";

import { BUSINESS_LOCATION, SUPPORT_EMAIL, SUPPORT_PHONE } from "@/lib/siteContact";

export const LEGAL_UPDATED = "7 December 2026";

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-xl font-bold text-[#1a1a1a]">{title}</h2>
      <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-[#404040]">{children}</div>
    </section>
  );
}

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="min-h-screen bg-[#f7f7f7] px-4 py-10 text-[#1a1a1a]">
      <article className="mx-auto max-w-3xl rounded-2xl border border-[#e6e6e6] bg-white p-6 md:p-10">
        <Link href="/" className="mb-8 inline-flex items-center gap-2 font-bold">
          <Wifi size={22} /> HotspotPro
        </Link>
        <h1 className="text-3xl font-black tracking-tight md:text-4xl">{title}</h1>
        <p className="mt-2 text-sm text-[#737373]">Last updated: {LEGAL_UPDATED}</p>
        {children}
        <LegalSection title="Contact us">
          <p>Questions about this page or your data:</p>
          <ul className="list-disc pl-5">
            {SUPPORT_EMAIL && <li>Email: <a className="underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></li>}
            {SUPPORT_PHONE && <li>Phone: {SUPPORT_PHONE}</li>}
            <li>HotspotPro, {BUSINESS_LOCATION}</li>
          </ul>
        </LegalSection>
        <p className="mt-10 border-t border-[#f0f0f0] pt-5 text-sm text-[#737373]">
          See also: <Link className="underline" href="/privacy">Privacy Policy</Link> · <Link className="underline" href="/terms">Terms of Service</Link>
        </p>
      </article>
    </main>
  );
}
