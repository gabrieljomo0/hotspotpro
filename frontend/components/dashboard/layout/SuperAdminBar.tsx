"use client";

// Shown only to the platform's super admin inside the normal dashboard:
//  - while "viewing as" a business: a blue bar saying whose data this is, with a way back;
//  - otherwise a thin bar with the way back into the platform (super admin) area.

import { useEffect, useState } from "react";
import { Eye, ShieldCheck } from "lucide-react";

import { purgeLocalCache } from "@/components/dashboard/context/localCache";

type Me = { super?: boolean; viewing?: { id: string; name: string } | null };

export function SuperAdminBar() {
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setMe(data))
      .catch(() => undefined);
  }, []);

  async function exit() {
    try {
      await fetch("/api/super/view", { method: "DELETE" });
    } catch {
      // go back regardless
    }
    purgeLocalCache();
    window.location.assign("/super-admin");
  }

  if (!me?.super) return null;

  if (me.viewing) {
    return (
      <div className="sticky top-0 z-[60] flex flex-wrap items-center justify-center gap-3 bg-primary px-4 py-2 text-sm font-semibold text-on-primary">
        <span className="min-w-0 text-center"><Eye size={16} className="mr-1.5 inline align-[-3px]" />Viewing <strong>{me.viewing.name}</strong> as super admin. Changes save to this business.</span>
        <button type="button" onClick={exit} className="rounded-md bg-surface px-3 py-1 text-xs font-bold text-ink hover:bg-soft">
          Back to platform admin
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
