"use client";

// Who is signed in (from /api/auth/me), fetched once per page load and shared by every component.

import { useEffect, useState } from "react";

export type Me = {
  authenticated?: boolean;
  role?: "admin" | "agent";
  super?: boolean;
  /** A business that someone set up and handed over to this owner: no Client Sites or Configuration. */
  managed?: boolean;
  /** Name of the person who set up and looks after a managed business. */
  managedBy?: string | null;
  installer?: { id: string; name: string; home?: string };
  installerView?: { tenantId: string; name: string; mode: "view" | "edit"; setup: boolean } | null;
  viewing?: { id: string; name: string } | null;
};

let cached: Promise<Me | null> | null = null;

export function loadMe(): Promise<Me | null> {
  if (!cached) {
    cached = fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<Me>) : null))
      .catch(() => null);
  }
  return cached;
}

/**
 * The client's own view of a business: its owner after handover, or the person who built it while
 * they are inside it (they see exactly what the client sees, without Configuration or Client Sites).
 */
export function isClientView(me: Me | null | undefined) {
  return !!me?.managed || !!me?.installerView;
}

export function useMe(): Me | null {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    let live = true;
    void loadMe().then((value) => {
      if (live) setMe(value);
    });
    return () => {
      live = false;
    };
  }, []);
  return me;
}
