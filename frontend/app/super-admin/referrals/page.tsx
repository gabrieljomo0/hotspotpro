"use client";

// Super admin: every business that signed up with someone's referral code, who referred it,
// and what the referrer has earned from it so far.

import Link from "next/link";
import { useState } from "react";
import { Search } from "lucide-react";

import { Badge, Card, Loading, Table, Td, inputClass, useApi, when, PageInfo } from "../ui";
import { platformMoney, usePlatformCurrency } from "@/lib/platformMoney";

type Referral = {
  id: string;
  business: string;
  referrerId: string;
  referrer: string;
  code: string;
  joinedAt: string;
  earningUntil: string;
  active: boolean;
  payments: number;
  paid: number;
  commission: number;
};

export default function SuperReferralsPage() {
  const { data, error } = useApi<{ referrals: Referral[]; rate: number; months: number }>("/api/super/referrals", 30000);
  const [query, setQuery] = useState("");
  usePlatformCurrency(); // re-render once the platform currency is known
  if (!data) return <Loading error={error} />;
  const q = query.trim().toLowerCase();
  const rows = data.referrals.filter((r) => !q || `${r.business} ${r.referrer} ${r.code}`.toLowerCase().includes(q));
  const totalCommission = data.referrals.reduce((s, r) => s + r.commission, 0);
  const referrers = new Set(data.referrals.map((r) => r.referrerId)).size;

  return (
    <>
      <PageInfo>Who referred whom. Referrers earn {data.rate}% of each subscription payment for {data.months} months.</PageInfo>

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          ["Referred businesses", String(data.referrals.length)],
          ["Referrers", String(referrers)],
          ["Commission earned", platformMoney(totalCommission)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-line bg-surface p-4">
            <p className="text-xs font-semibold text-muted">{label}</p>
            <p className="mt-1 text-2xl font-bold text-ink">{value}</p>
          </div>
        ))}
      </div>

      <div className="relative mb-4">
        <Search size={16} className="absolute left-3 top-3 text-faint" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by business, referrer or code" className={`${inputClass} pl-9`} />
      </div>

      <Card>
        <Table head={["Business", "Referred by", "Code", "Joined", "Earning until", "They paid", "Commission"]} empty={rows.length ? undefined : "No referrals yet."}>
          {rows.map((r) => (
            <tr key={r.id} data-testid="super-referral-row" className="align-top">
              <Td>
                <Link href={`/super-admin/businesses/${r.id}`} className="font-semibold text-ink hover:underline">{r.business}</Link>
              </Td>
              <Td>
                <Link href={`/super-admin/businesses/${r.referrerId}`} className="font-semibold text-ink hover:underline">{r.referrer}</Link>
              </Td>
              <Td className="font-mono text-xs">{r.code || "—"}</Td>
              <Td className="whitespace-nowrap">{when(r.joinedAt)}</Td>
              <Td className="whitespace-nowrap">
                <Badge tone={r.active ? "green" : "grey"}>{r.active ? "Earning" : "Ended"}</Badge>
                <p className="mt-1 text-xs text-faint">{when(r.earningUntil)}</p>
              </Td>
              <Td>
                {platformMoney(r.paid)}
                <p className="text-xs text-faint">{r.payments} payment{r.payments === 1 ? "" : "s"}</p>
              </Td>
              <Td className="font-semibold text-ink">{platformMoney(r.commission)}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
