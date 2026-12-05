"use client";

import type { ReactNode } from "react";

import { DashboardShell } from "@/components/dashboard/layout/DashboardShell";
import { InstallerBar } from "@/components/dashboard/layout/InstallerBar";
import { SuperAdminBar } from "@/components/dashboard/layout/SuperAdminBar";
import { StoreGate } from "@/components/dashboard/shared/StoreGate";

export default function DashboardsLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <StoreGate>
      <SuperAdminBar />
      <InstallerBar />
      <DashboardShell>{children}</DashboardShell>
    </StoreGate>
  );
}
