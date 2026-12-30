"use client";

// Everything done in the businesses installers built, in one list.

import { useState } from "react";

import { newPeriod, selBounds, selLabel, type PeriodSel } from "@/components/dashboard/routers/detail/PeriodPicker";
import { ActivityLog } from "../activity/ActivityLog";
import { DateBar } from "../DateBar";

export function ClientActivity() {
  const [period, setPeriod] = useState<PeriodSel>(() => newPeriod("week"));
  const [nowMs] = useState(() => Date.now());
  const range = selBounds(period, nowMs, 0);
  return (
    <>
      <DateBar value={period} onChange={setPeriod} nowMs={nowMs} testId="client-activity-period" />
      <ActivityLog clients from={range.start} to={period.id === "all" ? null : range.end} label={selLabel(period, nowMs)} />
    </>
  );
}
