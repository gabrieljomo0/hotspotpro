"use client";

// Where the installed app opens (manifest start_url). It sends each person straight to their own
// dashboard: an agent to their agent dashboard; the owner and system users (client, financial,
// technician…) to the business dashboard, which shows only what their role allows; the platform
// owner to Super admin. Not signed in: the sign-in page, then back here.

import { useEffect } from "react";

import { TowerLoading } from "@/components/TowerLoader";

export default function AppLauncher() {
  useEffect(() => {
    let stop = false;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((me: { authenticated?: boolean; role?: string; id?: string; super?: boolean; installer?: { home?: string } } | null) => {
        if (stop) return;
        let to = "/login?next=/app";
        if (me?.authenticated) {
          if (me.role === "agent" && me.id) to = `/agent-portal/${encodeURIComponent(me.id)}`;
          else if (me.installer?.home) to = me.installer.home;
          else to = me.super ? "/super-admin" : "/dashboards";
        }
        window.location.replace(to);
      })
      .catch(() => !stop && window.location.replace("/login?next=/app"));
    return () => {
      stop = true;
    };
  }, []);
  return <TowerLoading />;
}
