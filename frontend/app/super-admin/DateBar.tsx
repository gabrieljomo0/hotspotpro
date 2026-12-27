"use client";

// The top row of a super admin page: what the page needs on the left (tabs, filters), the dates in the right corner.

import type { ComponentProps, ReactNode } from "react";

import { PeriodPicker } from "@/components/dashboard/routers/detail/PeriodPicker";

export function DateBar({ children, ...picker }: { children?: ReactNode } & Omit<ComponentProps<typeof PeriodPicker>, "align" | "inline">) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3" data-testid="date-bar">
      {children && <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>}
      <div className="ml-auto"><PeriodPicker {...picker} align="end" /></div>
    </div>
  );
}
