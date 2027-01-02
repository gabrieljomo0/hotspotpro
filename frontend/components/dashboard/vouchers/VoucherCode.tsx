"use client";

// A voucher's code in a list, opening its details. An agent who may not see codes gets the last two characters only,
// and one who may not see use gets no link.

import Link from "@/components/shared/AppLink";
import { voucherUsageHref } from "../active-users/ActiveUserActionsMenu";
import { useCodeText } from "./voucherRights";

export function VoucherCode({ code, className = "font-mono font-semibold text-ink", testId, plain = false }: { code: string; className?: string; testId?: string; /** Nothing to open yet. */ plain?: boolean }) {
  const { shown, usage, codeText } = useCodeText();
  if (plain || !shown || !usage) return <span className={className}>{codeText(code)}</span>;
  return (
    <Link href={voucherUsageHref(code)} data-testid={testId} title="See this voucher's details: times, data used, devices and sites visited" className={`${className} hover:underline`}>
      {code}
    </Link>
  );
}
