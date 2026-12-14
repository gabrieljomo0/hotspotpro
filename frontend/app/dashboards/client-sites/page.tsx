"use client";

// Client Sites: build a complete WiFi business for a client, hand it over, and help later
// only while the client allows it (their Settings → Support access).
import { Suspense } from "react";

import { ClientSitesManager } from "@/components/client-sites/ClientSitesManager";

export default function ClientSitesPage() {
  return (
    <>
      <Suspense>
        <ClientSitesManager />
      </Suspense>
    </>
  );
}
