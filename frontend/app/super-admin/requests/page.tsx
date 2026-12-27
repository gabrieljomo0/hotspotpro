"use client";

import { confirmThen } from "@/components/dashboard/shared/askConfirm";
import Link from "next/link";
import { useState } from "react";

import { Badge, Card, ContactLinks, Loading, Table, Td, api, primaryButton, quietButton, dangerButton, useApi, when, type Owner, PageInfo } from "../ui";
import { parseWhen } from "../period";
import { platformMoney, usePlatformCurrency } from "@/lib/platformMoney";

export type Requests = {
  gateways: { key: string; tenantId: string; business: string; owner: Owner; gatewayName: string; loginUrl: string; testUsername: string; reason: string; requestedAt: string; handled: boolean }[];
  withdrawals: { id: string; tenantId: string; business: string; at: string; amount: number; method: string; account: string; accountName: string; status: "pending" | "paid" | "rejected"; note?: string; settledAt?: string }[];
};

export default function RequestsPage() {
  const { data, error, reload } = useApi<Requests>("/api/super/requests", 30000);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  usePlatformCurrency(); // re-render once the platform currency is known
  if (!data) return <Loading error={error} />;

  async function run(id: string, url: string, body: unknown) {
    setBusy(id);
    setMsg("");
    try {
      await api(url, { method: "PATCH", body: JSON.stringify(body) });
      await reload();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  const pendingW = data.withdrawals.filter((w) => w.status === "pending");
  const openG = data.gateways.filter((g) => !g.handled);

  return (
    <>
      <PageInfo>Things business owners are waiting on you for.</PageInfo>
      {msg && <p className="mb-4 rounded-lg bg-red-50 px-4 py-2 text-sm font-semibold text-red-700">{msg}</p>}

      <Card
        title={`Referral withdrawals (${pendingW.length} waiting)`}
        subtitle="Owners asking to be paid their referral earnings. Send the money yourself (MoMo or bank), then mark it paid."
      >
        <Table head={["Asked", "Business", "Amount", "Pay to", "Status", ""]} empty={data.withdrawals.length ? undefined : "No withdrawal requests yet."}>
          {data.withdrawals.map((w) => (
            <tr key={`${w.tenantId}:${w.id}`} className="align-top">
              <Td className="whitespace-nowrap">{when(w.at)}</Td>
              <Td><Link href={`/super-admin/businesses/${w.tenantId}`} className="font-semibold text-ink hover:underline">{w.business}</Link></Td>
              <Td className="font-semibold text-ink">{platformMoney(w.amount)}</Td>
              <Td>{w.method}<p className="font-mono text-xs">{w.account}</p><p className="text-xs text-faint">{w.accountName}</p></Td>
              <Td>
                <Badge tone={w.status === "pending" ? "amber" : w.status === "paid" ? "green" : "red"}>{w.status}</Badge>
                {w.settledAt && <p className="mt-1 text-xs text-faint">{when(w.settledAt)}</p>}
              </Td>
              <Td>
                {w.status === "pending" && (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={!!busy} onClick={() => { confirmThen(`Have you sent ${platformMoney(w.amount)} to ${w.business}? This cannot be changed back.`, "Yes, I sent it", () => void run(w.id, "/api/super/referrals", { tenantId: w.tenantId, id: w.id, status: "paid" })); }} className={primaryButton}>Mark paid</button>
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={() => {
                        const note = window.prompt("Why is it rejected? (the owner sees this)");
                        if (note !== null) void run(w.id, "/api/super/referrals", { tenantId: w.tenantId, id: w.id, status: "rejected", note });
                      }}
                      className={dangerButton}
                    >
                      Reject
                    </button>
                  </div>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card
        title={`Payment gateway requests (${openG.length} open)`}
        subtitle="Owners asking for a payment gateway that is not on the list yet. Contact them, then tick it off."
      >
        <Table head={["Business", "Gateway", "Why", "Asked", "Contact", ""]} empty={data.gateways.length ? undefined : "No gateway requests yet."}>
          {data.gateways.map((g) => (
            <tr key={g.key} className={`align-top ${g.handled ? "opacity-60" : ""}`}>
              <Td><Link href={`/super-admin/businesses/${g.tenantId}`} className="font-semibold text-ink hover:underline">{g.business}</Link></Td>
              <Td>
                <span className="font-semibold text-ink">{g.gatewayName}</span>
                {g.loginUrl && <p className="break-all text-xs">{g.loginUrl}</p>}
                {g.testUsername && <p className="text-xs text-faint">Test user: {g.testUsername}</p>}
              </Td>
              <Td className="max-w-[260px]">{g.reason || "—"}</Td>
              <Td className="whitespace-nowrap">{parseWhen(g.requestedAt) ? when(new Date(parseWhen(g.requestedAt)!).toISOString()) : g.requestedAt || "—"}</Td>
              <Td><ContactLinks owner={g.owner} compact /></Td>
              <Td>
                <button type="button" disabled={!!busy} onClick={() => void run(g.key, "/api/super/requests", { key: g.key, handled: !g.handled })} className={g.handled ? quietButton : primaryButton}>
                  {g.handled ? "Reopen" : "Done"}
                </button>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
