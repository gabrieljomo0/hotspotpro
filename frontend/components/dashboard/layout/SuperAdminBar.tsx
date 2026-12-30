"use client";

// Shown only to the platform's super admin inside the normal dashboard:
//  - while "viewing as" a business: a blue bar saying whose data this is, with a way back;
//  - otherwise a thin bar with the way back into the platform (super admin) area.

import { usePathname } from "next/navigation";
import { backToSuperAdmin, forgetTabView, tabView } from "@/lib/tabView";
import { useEffect, useState } from "react";
import { Eye, ShieldCheck } from "lucide-react";

import { purgeLocalCache } from "@/components/dashboard/context/localCache";

type Me = { super?: boolean; viewing?: { id: string; name: string } | null; installerView?: object | null };

export function SuperAdminBar() {
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setMe(data))
      .catch(() => undefined);
  }, []);

  // This tab was opened for a business that is gone: never leave their own data up in its place.
  const gone = !!me?.super && !!tabView() && !me.viewing && !me.installerView;
  useEffect(() => { if (gone) { forgetTabView(); window.location.replace("/super-admin/businesses"); } }, [gone]);

  // Several businesses can be open: the tab says which one it is.
  const pathname = usePathname();
  const open = me?.viewing?.name;
  useEffect(() => {
    if (open && !document.title.startsWith(open)) document.title = `${open} | HotspotPro`;
  }, [open, pathname]);

  // A client site they are building (Client Sites) is still one setting for the whole browser. When another tab
  // changed it, this tab would act on the wrong business: start again as soon as it is looked at.
  const shown = me?.super ? me.viewing?.id ?? "own" : null;
  useEffect(() => {
    if (!shown) return;
    const check = () => {
      if (document.visibilityState !== "visible") return;
      fetch("/api/auth/me", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((now: Me | null) => {
          if (!now?.super || (now.viewing?.id ?? "own") === shown) return;
          purgeLocalCache();
          window.location.reload();
        })
        .catch(() => undefined);
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [shown]);

  async function exit() {
    if (!tabView()) {
      try {
        await fetch("/api/super/view", { method: "DELETE" });
      } catch {
        // go back regardless
      }
      purgeLocalCache();
    }
    backToSuperAdmin();
  }

  if (!me?.super || me.installerView || gone) return null; // a client site being built has its own bar

  if (me.viewing) {
    return (
      <div className="sticky top-0 z-[60] flex flex-wrap items-center justify-center gap-3 bg-primary px-4 py-2 text-sm font-semibold text-on-primary">
        <span className="min-w-0 text-center"><Eye size={16} className="mr-1.5 inline align-[-3px]" />Viewing <strong>{me.viewing.name}</strong> as super admin. Changes save to this business.</span>
        <button type="button" onClick={exit} className="rounded-md bg-surface px-3 py-1 text-xs font-bold text-ink hover:bg-soft">
          Back to super admin
        </button>
      </div>
    );
  }

  return (
    <div data-testid="super-admin-link" className="flex flex-wrap items-center justify-center gap-3 bg-primary px-4 py-1.5 text-xs font-semibold text-on-primary">
      <span className="min-w-0 text-center"><ShieldCheck size={14} className="mr-1.5 inline align-[-2px]" />You are the platform owner. This is your own business dashboard.</span>
      <a href="/super-admin" className="rounded-md bg-surface px-3 py-1 text-xs font-bold text-ink hover:bg-soft">
        Open super admin
      </a>
    </div>
  );
}
