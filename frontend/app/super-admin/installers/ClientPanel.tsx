"use client";

// One client business, opened under its row: how it is doing, what was done there lately, and what to do for it.

import Link from "next/link";
import { useState } from "react";

import type { Entry } from "../activity/ActivityLog";
import { sumDays, type SalesDays } from "../period";
import { ContactLinks, Loading, Stat, money, quietButton, useApi, when, type Owner } from "../ui";

type Detail = {
  tenant: { owner: Owner; stats: { vouchers: number; activeUsers: number }; voucherSales?: SalesDays };
  routersLive?: { live: string }[];
  activeUsers?: unknown[];
  voucherCounts?: Record<string, number>;
};
const DAY_MS = 86400000;

export function ClientPanel({ id }: { id: string }) {
  const { data, error } = useApi<Detail>(`/api/super/tenants/${encodeURIComponent(id)}`);
  const log = useApi<{ entries: Entry[] }>(`/api/super/activity?view=all&limit=8&tenant=${encodeURIComponent(id)}`);
  const [now] = useState(() => Date.now());
  if (!data) return <Loading error={error} />;
  const t = data.tenant, routers = data.routersLive ?? [], today = new Date(now).setHours(0, 0, 0, 0);
  const sold = sumDays(t.voucherSales, today - 29 * DAY_MS, now + DAY_MS), soldToday = sumDays(t.voucherSales, today, now + DAY_MS);
  const page = `/super-admin/businesses/${encodeURIComponent(id)}`, button = `${quietButton} py-1.5!`;
  return (
    <div className="space-y-4" data-testid="client-panel">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Routers online" value={`${routers.filter((r) => r.live === "online").length} / ${routers.length}`} />
        <Stat label="Users online" value={data.activeUsers?.length ?? t.stats.activeUsers} />
        <Stat label="Vouchers" value={t.stats.vouchers} hint={Object.entries(data.voucherCounts ?? {}).map(([k, v]) => `${v} ${k.toLowerCase()}`).join(" · ") || undefined} />
        <Stat label="Sold today" value={money(soldToday.m)} hint={`${soldToday.n} sold`} />
        <Stat label="Sold, 30 days" value={money(sold.m)} hint={`${sold.n} sold`} />
      </div>
      <div>
        <p className="mb-2 text-sm font-bold text-ink">Latest activity</p>
        {!log.data ? <Loading error={log.error} /> : log.data.entries.length === 0 ? <p className="text-sm text-muted">Nothing done here yet.</p> : (
          <ul className="space-y-1.5 text-sm">
            {log.data.entries.map((e) => (
              <li key={e.id} className="flex flex-wrap gap-x-3"><span className="whitespace-nowrap text-muted">{when(e.at)}</span><span className="font-semibold text-ink">{e.who}</span><span className="text-ink-2 [overflow-wrap:anywhere]">{e.text}</span></li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/super-admin/announcements?business=${encodeURIComponent(id)}`} className={button} data-testid="client-notice">Send a notice</Link>
        <Link href={`${page}?tab=activity`} className={button}>All activity</Link>
        <Link href={`${page}?tab=vouchers`} className={button}>Vouchers</Link>
        <Link href={`${page}?tab=users`} className={button}>Users online</Link>
        <Link href={page} className={button} data-testid="client-page">Sign-in, subscription and more</Link>
        <ContactLinks owner={t.owner} compact />
      </div>
    </div>
  );
}
