"use client";

// Installers → Clients: every account can build WiFi businesses for clients and hand them over.
import { Suspense } from "react";

import { PlatformInstallerPortal } from "@/components/installer/PlatformInstallerPortal";
import { BackLink } from "@/components/dashboard/shared/BackLink";

export default function InstallerClientsPage() {
  return (
    <>
      <BackLink />
      <Suspense>
        <PlatformInstallerPortal embedded />
      </Suspense>
    </>
  );
}
