"use client";

// Installer -> My Client Sites: build a complete WiFi business for a client, hand it over, and help later only when
// the client lets them in. Everybody may look; the first New client site asks for installer access.
import { Suspense } from "react";

import { useMe } from "@/components/dashboard/shared/useMe";
import { ClientSitesManager } from "@/components/client-sites/ClientSitesManager";

export default function ClientSitesPage() {
  const me = useMe();
  if (!me) return null;
  return (
    <Suspense>
      <ClientSitesManager approved={!!me.installs} />
    </Suspense>
  );
}
