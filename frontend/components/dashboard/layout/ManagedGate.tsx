"use client";

// In a business that someone set up and handed over to its owner, Configuration and Client Sites
// stay with the person who built it. The owner sees why, and how to let them help.

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Lock } from "lucide-react";

import { MoneyCode } from "@/components/dashboard/layout/MoneyCode";
import { OwnPasswordButton } from "@/components/dashboard/layout/OwnPassword";
import { isClientView, keptBack, moneyIsTheirs, noConfiguration, useMe } from "@/components/dashboard/shared/useMe";
import { canUse, featureOfPath, isTesting, setOwnerPreview, useOwnerPreview } from "@/components/dashboard/shared/features";

const KEPT = [
  "/dashboards/configuration",
  "/dashboards/client-sites",
  "/dashboards/settings/hotspot",
  "/dashboards/settings/captive-portal",
  "/dashboards/settings/sites",
  "/dashboards/settings/domain",
];
/** Pages under Configuration that stay the owner's: pausing internet, and looking at the network map. (Selling online is Settings → Payments.) */
const OPEN = ["/dashboards/configuration/pause-internet", "/dashboards/configuration/network-map"];
/** In a client's business these are not for the installer. */
const OWNERS_ONLY = ["/dashboards/settings/payments", "/dashboards/settings/users", "/dashboards/settings/roles"];
/** Selling waits too while the installer still knows the password. */
const OWN_PASSWORD_FIRST = [...OWNERS_ONLY, "/dashboards/vouchers", "/dashboards/agents"];
const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

export function ManagedGate({ children }: { children: ReactNode }) {
  const me = useMe();
  const ownerPreview = useOwnerPreview();
  const path = usePathname() ?? "";
  // New features not released yet (Platform Admin → New features): only the super admin's own business and testing accounts may open them.
  const feature = featureOfPath(path);
  if (me && feature && !canUse(me, feature.key)) {
    return (
      <section className="mx-auto mt-10 max-w-lg rounded-2xl border border-line bg-surface p-8 text-center" data-testid="coming-soon-gate">
        <p className="text-lg font-bold text-ink">Coming soon</p>
        <p className="mt-2 text-sm text-muted">This part of HotspotPro is still being prepared. It will appear in your menu once it is ready.</p>
        <Link href="/dashboards" className="mt-5 inline-block rounded-xl border border-line px-4 py-2 text-sm font-bold text-ink-2">
          Back to dashboard
        </Link>
      </section>
    );
  }
  const unreleased = !!feature && isTesting(me, feature.key);
  const testing = !unreleased ? null : ownerPreview ? (
    <p className="mb-3 text-right text-xs text-muted" data-testid="owner-preview-bar">
      Seeing {feature.name} as owners will.{" "}
      <button type="button" onClick={() => setOwnerPreview(false)} className="font-semibold text-ink underline" data-testid="owner-preview-stop">
        Stop preview
      </button>
    </p>
  ) : (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900" data-testid="testing-banner">
      <span className="flex-1">
        <b>Testing:</b> {feature.name} is not released yet. It shows only in the super admin&apos;s own business and in testing accounts.
        {me?.super && <> Release it in <Link href="/super-admin/in-progress" target="_blank" className="font-semibold underline">Super admin → New features</Link>.</>}
      </span>
      <button type="button" onClick={() => setOwnerPreview(true)} className="rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-bold text-amber-900" data-testid="owner-preview-start">
        See it as owners will
      </button>
    </div>
  );
  if (me?.payOff && under(path, "/dashboards/settings/payments")) {
    return (
      <section className="mx-auto mt-10 max-w-lg rounded-2xl border border-line bg-surface p-8 text-center" data-testid="pay-off">
        <p className="text-lg font-bold text-ink">HotspotPro looks after your payments</p>
        <p className="mt-2 text-sm text-muted">The Mobile Money and payment gateway details of this business are set by HotspotPro. Contact us if they need changing.</p>
        <Link href="/dashboards/support" className="mt-5 inline-block rounded-xl bg-primary px-4 py-2 text-sm font-bold text-on-primary">Contact HotspotPro</Link>
      </section>
    );
  }
  if (me?.defaultLogin && OWN_PASSWORD_FIRST.some((base) => under(path, base))) {
    return (
      <section className="mx-auto mt-10 max-w-lg rounded-2xl border border-line bg-surface p-8 text-center" data-testid="own-password-first">
        <p className="text-lg font-bold text-ink">Choose your own password first</p>
        <p className="mb-5 mt-2 text-sm text-muted">The person who set up your business still knows your password. Change it, and then you can make vouchers, add agents and set where your money goes.</p>
        <OwnPasswordButton className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-on-primary" />
      </section>
    );
  }
  if (me?.moneyLocked && !me.staff && under(path, "/dashboards/settings/payments")) return <MoneyCode />;
  if (moneyIsTheirs(me) && OWNERS_ONLY.some((base) => under(path, base))) {
    return (
      <section className="mx-auto mt-10 max-w-lg rounded-2xl border border-line bg-surface p-8 text-center" data-testid="owners-only">
        <p className="text-lg font-bold text-ink">Only the owner sets this</p>
        <p className="mt-2 text-sm text-muted">The Mobile Money and bank details that receive the money, and the people who may sign in, are set by the owner of {me?.installerView?.name} in their own account.</p>
        <Link href="/dashboards" className="mt-5 inline-block rounded-xl border border-line px-4 py-2 text-sm font-bold text-ink-2">
          Back to dashboard
        </Link>
      </section>
    );
  }
  if (keptBack(me, path)) {
    return (
      <section className="mx-auto mt-10 max-w-lg rounded-2xl border border-line bg-surface p-8 text-center" data-testid="kept-back">
        <p className="text-lg font-bold text-ink">Looked after for you</p>
        <p className="mt-2 text-sm text-muted">{me?.managedBy || "The person who set up your business"} takes care of this part. Ask them if you need it.</p>
        <Link href="/dashboards" className="mt-5 inline-block rounded-xl border border-line px-4 py-2 text-sm font-bold text-ink-2">
          Back to dashboard
        </Link>
      </section>
    );
  }
  // The person who set it up works on Configuration; only their client does not have it.
  if (!(under(path, "/dashboards/client-sites") ? isClientView(me) || noConfiguration(me) : noConfiguration(me)) || !KEPT.some((base) => under(path, base)) || OPEN.some((base) => under(path, base)))
    return (
      <>
        {testing}
        {children}
      </>
    );
  const config = !path.startsWith("/dashboards/client-sites");
  return (
    <section className="mx-auto mt-10 max-w-lg rounded-2xl border border-line bg-surface p-8 text-center" data-testid="managed-gate">
      <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-on-primary">
        <Lock size={20} />
      </div>
      <p className="text-lg font-bold text-ink">{config ? "Configuration is handled for you" : "Client Sites is not part of this account"}</p>
      <p className="mt-2 text-sm text-muted">
        {config
          ? me?.installerEnded ? "HotspotPro looks after router settings, sites, the hotspot and the login page for you. You can still see your routers and the network map, reboot routers and manage users in My Network. If something needs changing, contact us." : "The person who set up your business looks after router settings, sites, the hotspot and the login page. You can still see your routers and the network map, reboot routers and manage users in My Network. If something needs changing, ask them: they send you a request and you let them in. If they do not help you, contact HotspotPro and we do it for you."
          : "This business was set up for you. Everything else, including agents, packages and vouchers, is yours to run."}
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {config && me?.managed && !me.installerEnded && (
          <Link href="/dashboards/settings/support-access" className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-on-primary">
            Open Support access
          </Link>
        )}
        {config && (
          <Link href="/dashboards/support" className="rounded-xl border border-line px-4 py-2 text-sm font-bold text-ink-2" data-testid="contact-hotspotpro">
            Contact HotspotPro
          </Link>
        )}
        <Link href="/dashboards" className="rounded-xl border border-line px-4 py-2 text-sm font-bold text-ink-2">
          Back to dashboard
        </Link>
      </div>
    </section>
  );
}
