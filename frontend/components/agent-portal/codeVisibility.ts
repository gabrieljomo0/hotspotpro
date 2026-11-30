"use client";

// Main hotspot settings → Agents → "Agents can see voucher codes". When off, the agent portal's
// lists show codes masked (last 2 characters only). Printed sheets still carry the full codes,
// because a printed voucher has to be readable to be sold.

import { useDashboard } from "@/components/dashboard/context/DashboardContext";

export function useShowVoucherCodes(): boolean {
  const { hotspotPolicySettings } = useDashboard();
  return hotspotPolicySettings?.allowAgentsToViewVoucherCodes !== false;
}

export function maskCode(code: string): string {
  return code.length <= 2 ? "••" : `${"•".repeat(Math.min(6, code.length - 2))}${code.slice(-2)}`;
}
