"use client";

// Flat fee: every router is paid for on its own. One that is not paid is switched off by itself (its login
// page, new vouchers and its settings) while the other routers go on. These are the parts that say so.

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { CalendarClock } from "lucide-react";

import { formatAccessDate, type RouterAccess } from "../shared/useAccess";

const RenewSubscriptionModal = dynamic(
  () => import("../settings/RenewSubscriptionModal").then((m) => m.RenewSubscriptionModal),
  { ssr: false },
);

/** Shown on the router's own page in place of its tabs. */
export function UnpaidRouterPanel({ access }: { access?: RouterAccess }) {
  const [paying, setPaying] = useState(false);
  return (
    <article data-testid="router-unpaid" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-red-200 bg-red-50 p-5">
      <div className="min-w-0 flex-1">
        <p className="text-base font-bold text-red-900">This router is not paid for, so it is switched off</p>
        <p className="mt-1 text-sm text-red-900">
          {access ? `Payment was due on ${formatAccessDate(access.untilMs)}. ` : ""}
          Customers cannot log in on it, and you cannot make vouchers for it or change it, until you pay.
        </p>
      </div>
      <button type="button" data-testid="pay-router" onClick={() => setPaying(true)} className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-700">
        <CalendarClock size={16} /> Pay for this router
      </button>
      {paying && <RenewSubscriptionModal routerIds={access ? [access.id] : undefined} onClose={() => setPaying(false)} />}
    </article>
  );
}

/** Under a router picker: the routers left out because they are not paid. */
export function UnpaidRoutersNote({ routers }: { routers: { ip: string; name: string; unpaid?: boolean }[] }) {
  const names = routers.filter((r) => r.unpaid).map((r) => r.name.split(" (")[0]);
  if (!names.length) return null;
  return (
    <p data-testid="routers-unpaid-note" className="mt-2 text-xs font-semibold text-red-600">
      Not paid, so no vouchers for: {names.join(", ")}.{" "}
      <Link href="/dashboards/payments/subscription" className="underline">Pay now</Link>
    </p>
  );
}
