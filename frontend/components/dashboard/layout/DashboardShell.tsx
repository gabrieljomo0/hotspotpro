"use client";

import { NewPasswordHost } from "../agents/NewPasswordHost";
import { useEffect, useState, type ReactNode } from "react";

import { DashboardSidebar } from "./DashboardSidebar";
import { FloatingHelp } from "@/components/support/AiSupportChat";
import { DashboardTopbar } from "./DashboardTopbar";
import { ConfirmationDialog } from "../dialogs/ConfirmationDialog";
import { RouterTaskHost } from "../routers/RouterTaskHost";
import { RouterEditHost } from "../routers/RouterEditHost";
import { InstallAppButton } from "@/components/InstallAppButton";
import { AnnouncementBar } from "@/components/AnnouncementBar";
import { ReprovisionScriptHost } from "../routers/ReprovisionScriptHost";
import { DashboardLoader } from "../shared/DashboardLoader";
import { Toast } from "../shared/Toast";
import { CurrencyGate } from "../shared/CurrencyGate";
import { NewApplicationPopup } from "../agents/application/NewApplicationPopup";
import { useDashboard } from "../context/DashboardContext";
import { DetailsPopup } from "../shared/BusinessDetails";
import { SubscriptionReminder } from "./SubscriptionReminder";

function WelcomeNote() {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    try {
      setText(window.sessionStorage.getItem("hotspotpro:welcome"));
    } catch {
      setText(null);
    }
  }, []);
  if (!text) return null;
  return (
    <p data-testid="welcome-email-note" className="mb-4 rounded-xl border border-focus bg-primary px-4 py-3 text-sm leading-6 text-on-primary print:hidden">
      {text}
      <button
        type="button"
        className="ml-3 underline"
        onClick={() => {
          setText(null);
          try { window.sessionStorage.removeItem("hotspotpro:welcome"); } catch { /* already gone */ }
        }}
      >
        Dismiss
      </button>
    </p>
  );
}

export function DashboardShell({ children }: { children: ReactNode }) {
  const controller = useDashboard();

  if (!controller.themeLoaded) {
    return <DashboardLoader />;
  }

  return (
    <div
      id="dashboard-root"
      data-theme={controller.theme}
      className={`flex min-h-screen bg-soft text-ink transition-colors duration-300 ${
        controller.darkMode ? "dark" : ""
      }`}
    >
      <div className="print:hidden">
        <DashboardSidebar
          mobileOpen={controller.mobileSidebarOpen}
          collapsed={controller.sidebarCollapsed}
          onCloseMobile={() => controller.setMobileSidebarOpen(false)}
          onToggleCollapse={() =>
            controller.setSidebarCollapsed((current) => !current)
          }
        />
      </div>

      <div className="h-screen min-w-0 flex-1 overflow-y-auto print:h-auto print:overflow-visible">
        <div className="print:hidden">
          <DashboardTopbar
            onOpenMobile={() => controller.setMobileSidebarOpen(true)}
          />
          <AnnouncementBar audience="dashboards" />
        </div>

        <main className="p-4 md:p-6 print:p-0">
          <WelcomeNote />
          <SubscriptionReminder />
          {children}
        </main>
      </div>

      <ConfirmationDialog
        confirmAction={controller.confirmAction}
        onCancel={controller.cancelConfirmAction}
        onConfirm={controller.confirmDialogAction}
      />
      <FloatingHelp />
      <RouterTaskHost />
      <RouterEditHost />
      <ReprovisionScriptHost />
      <NewPasswordHost />

      <Toast message={controller.toastMessage} />
      <NewApplicationPopup />
      <CurrencyGate />
      <DetailsPopup />
      {/* Install stays at the bottom of the site only; users can close it. */}
      <InstallAppButton />
    </div>
  );
}
