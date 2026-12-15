"use client";

import type { ReactNode } from "react";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { SuperAdminBar } from "@/components/dashboard/layout/SuperAdminBar";
import { StoreGate } from "@/components/dashboard/shared/StoreGate";
import { Toast } from "@/components/dashboard/shared/Toast";
import { InstallAppButton } from "@/components/InstallAppButton";

function ToastHost() {
  // The admin shell shows these; the agent portal needs its own so agents
  // actually see what happened ("12 vouchers generated", "wallet doesn't
  // cover that", "preset saved", …).
  const { toastMessage } = useDashboard();
  return <Toast message={toastMessage} />;
}

// Every agent-portal screen waits for saved data first, so a dashboard
// opened in its own tab shows the agent's real, current details.
function ThemedPortal({ children }: { children: ReactNode }) {
  const { darkMode, theme } = useDashboard();
  return (
    <div id="dashboard-root" data-theme={theme} className={darkMode ? "dark" : undefined}>
      {children}
    </div>
  );
}

export function AgentPortalShell({ children }: { children: ReactNode }) {
  return (
    <StoreGate>
      {/* Super admin who opened this from Super admin → Businesses: shows whose portal this is and a way back. */}
      <SuperAdminBar />
      <ThemedPortal>{children}</ThemedPortal>
      <ToastHost />
      {/* Installs "HotspotPro Agent": opening it goes straight to this agent's dashboard. */}
      <InstallAppButton label="Install your agent dashboard" dismissKey="hotspotpro:pwa-agent-dismissed" />
    </StoreGate>
  );
}
