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
      <div className="sticky top-0 z-[60] flex flex-wrap items-center justify-center gap-3 bg-[#1a1a1a] px-4 py-2 text-sm font-semibold text-white">
        <span className="flex items-center gap-2"><Eye size={16} /> Super admin view: you are inside <strong>{me.viewing.name}</strong> with full access. Changes you make are saved to this business.</span>
        <button type="button" onClick={exit} className="rounded-md bg-white px-3 py-1 text-xs font-bold text-[#1a1a1a] hover:bg-[#f4f4f4]">
          Back to platform admin
        </button>
      </div>
    );
  }

  return (
    <div data-testid="super-admin-link" className="flex flex-wrap items-center justify-center gap-3 bg-[#1a1a1a] px-4 py-1.5 text-xs font-semibold text-white">
      <span className="flex items-center gap-2"><ShieldCheck size={14} /> You are the platform owner. This is your own business dashboard.</span>
      <a href="/super-admin" className="rounded-md bg-white px-3 py-1 text-xs font-bold text-[#1a1a1a] hover:bg-[#f4f4f4]">
        Open super admin
      </a>
    </div>
  );
}
