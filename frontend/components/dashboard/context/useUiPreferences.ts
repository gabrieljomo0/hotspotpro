"use client";

// Pure display-preference state: whether the mobile sidebar is open, the
// sidebar collapsed state, dark mode, the admin's own dashboard language,
// and which date-range period the main dashboard is showing. None of this
// is read by business logic (vouchers, agents, routers, etc) — it only
// controls how the dashboard looks and is laid out.
//
// showToast/logActivity are passed in rather than imported directly,
// since this hook is called from inside DashboardProvider after
// useNotifications() has already run.

import { useEffect, useState } from "react";
import { defaultPeriod, type RevenuePeriod } from "@/components/dashboard/agents/directory/revenuePeriod";

type Period = RevenuePeriod;

/** The dashboard colour themes. The landing page and captive portal always use yellow. */
export type DashboardTheme = "yellow" | "blue" | "dark" | "navy";
export const DASHBOARD_THEMES: Array<{ id: DashboardTheme; label: string; swatch: [string, string] }> = [
  { id: "yellow", label: "White & yellow", swatch: ["#ffffff", "#facc15"] },
  { id: "blue", label: "White & blue", swatch: ["#ffffff", "#2563eb"] },
  { id: "dark", label: "Dark", swatch: ["#1e1e22", "#facc15"] },
  { id: "navy", label: "Dark blue", swatch: ["#111a2e", "#4f8cff"] },
];
/** Themes with a dark background (they also turn on the `dark:` styles). */
export const isDarkTheme = (t: string) => t === "dark" || t === "navy";
const isTheme = (v: string | null): v is DashboardTheme => v === "yellow" || v === "blue" || v === "dark" || v === "navy";

export function useUiPreferences(
  showToast: (message: string) => void,
  logActivity: (category: "Settings", message: string) => void,
) {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [theme, setThemeState] = useState<DashboardTheme>("yellow");
  const [themeLoaded, setThemeLoaded] = useState(false);
  const [dashboardLanguage, setDashboardLanguage] = useState("English");
  // The main dashboard's period (Day / Week / Month / Year / Custom / All time); this week to start.
  const [dashboardPeriod, setDashboardPeriod] = useState<Period>(() => ({ ...defaultPeriod(), kind: "week" }));

  // Load the saved theme preference once, on first mount, from the browser.
  useEffect(() => {
    const savedTheme = localStorage.getItem("hotspotpro-theme");
    // White & yellow unless the person picked another theme ("light" was the old name for it).
    setThemeState(isTheme(savedTheme) ? savedTheme : "yellow");
    setThemeLoaded(true);
  }, []);

  function setTheme(next: DashboardTheme) {
    setThemeState(next);
    localStorage.setItem("hotspotpro-theme", next);
  }

  const darkMode = isDarkTheme(theme);

  function updateDashboardLanguage(language: string) {
    setDashboardLanguage(language);
    showToast(
      language === "English"
        ? "Dashboard language set to English."
        : `Dashboard language preference saved as ${language}. Full ${language} translation of every screen is still in progress — most text will remain in English for now.`,
    );
    logActivity("Settings", `Changed dashboard language preference to ${language}.`);
  }

  return {
    mobileSidebarOpen,
    setMobileSidebarOpen,
    sidebarCollapsed,
    setSidebarCollapsed,
    darkMode,
    theme,
    setTheme,
    themeLoaded,
    dashboardLanguage,
    updateDashboardLanguage,
    dashboardPeriod,
    setDashboardPeriod,
  };
}
