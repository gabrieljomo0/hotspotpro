import { usePersistedState } from "./usePersistedState";
import type { RevenueSettings } from "../shared/types";
import { setRevenueDay } from "../shared/revenueDay";

const initialRevenueSettings: RevenueSettings = {
  defaultTimeframe: "Daily",
  lowRevenueAlertEnabled: false,
  lowRevenueAlertThreshold: 100,
  monthlyRevenueGoal: 5000,
  includeGiveawaysInReports: false,
  dayStartsAt: "00:00",
  weekStartsOn: 1,
};

export function useRevenueSettingsState(
  showToast: (message: string) => void,
  logActivity: (category: "Settings", message: string) => void,
) {
  // Saved for the business (agents read it too, so their totals use the same revenue day).
  const [revenueSettings, setRevenueSettings] = usePersistedState<RevenueSettings>("revenueSettings", initialRevenueSettings);
  // Every revenue total and chart reads the day start from here while rendering.
  setRevenueDay(revenueSettings);

  function updateRevenueSettings(updates: Partial<RevenueSettings>) {
    setRevenueSettings((current) => ({ ...current, ...updates }));
  }

  function saveRevenueSettings() {
    showToast("Revenue settings saved.");
    logActivity("Settings", "Updated revenue controls.");
  }

  return {
    revenueSettings,
    updateRevenueSettings,
    saveRevenueSettings,
  };
}
