"use client";

// The owner of a business that someone set up for them gets a blue strip and a strip saying
// who looks after it, so it is never mixed up with the dashboard of the person who built it.

import Link from "next/link";
import type { ReactNode } from "react";
import { ShieldCheck } from "lucide-react";

import { OwnPasswordButton } from "@/components/dashboard/layout/OwnPassword";
import { SupportRequest } from "@/components/dashboard/layout/SupportRequest";
import { isClientView, useMe } from "@/components/dashboard/shared/useMe";

export function ClientTheme({ children }: { children: ReactNode }) {
  const me = useMe();
  if (!isClientView(me)) return <>{children}</>;
  // The person who built it sees the client's colours too; their own bar (InstallerBar) is already on top.
  if (!me?.managed) return <div className="client-theme" data-theme="blue" data-testid="client-theme">{children}</div>;
  return (
    <div className="client-theme" data-theme="blue" data-testid="client-theme">
      <div className="sticky top-0 z-[60] flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-primary-hover px-4 py-1.5 text-xs font-semibold text-on-primary">
        <span className="flex items-center gap-1.5">
          <ShieldCheck size={14} /> Your WiFi business{me.managedBy ? ` · set up and supported by ${me.managedBy}` : ""}
        </span>
        <Link href="/dashboards/settings/support-access" className="underline underline-offset-2">
          Support access
        </Link>
        {me.defaultLogin && <OwnPasswordButton className="rounded-md bg-surface px-3 py-1 font-bold text-ink" />}
        <SupportRequest />
      </div>
      {children}
    </div>
  );
}
