"use client";

// Client Sites: build a complete WiFi business for a client, hand it over, and help later
// only when the client lets them in. For installers the super admin approved; anybody else is shown where to apply.
import Link from "next/link";
import { Suspense } from "react";

import { useMe } from "@/components/dashboard/shared/useMe";
import { ClientSitesManager } from "@/components/client-sites/ClientSitesManager";

export default function ClientSitesPage() {
  const me = useMe();
  if (!me) return null;
  if (!me.installs)
    return (
      <section className="mx-auto mt-10 max-w-lg rounded-2xl border border-line bg-surface p-8 text-center" data-testid="installers-only">
        <p className="text-lg font-bold text-ink">For approved installers</p>
        <p className="mt-2 text-sm text-muted">Client Sites is for installers who set up WiFi businesses for other people. Apply once, and it opens for you when your application is approved.</p>
        <Link href="/dashboards/client-sites/certified" className="mt-5 inline-block rounded-xl bg-primary px-4 py-2 text-sm font-bold text-on-primary">Apply as an installer</Link>
      </section>
    );
  return (
    <>
      <Suspense>
        <ClientSitesManager />
      </Suspense>
    </>
  );
}
