"use client";

// Super admin → Website. Pricing shown on the landing page, charging businesses on or off
// (off = HotspotPro is free for every business), Hotspot Plan and the FAQ.
// The support team is on its own page: Super admin → Support team.
// The landing page menu switches are on their own page: Super admin → Landing menu.

import { askConfirm, confirmThen } from "@/components/dashboard/shared/askConfirm";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUp, Plus, Trash2 } from "lucide-react";

import { Badge, Card, Loading, api, inputClass, primaryButton, quietButton, useApi, when } from "../ui";
import { Toggle } from "../Toggle";
import { currencyLabel, platformMoney, usePlatformCurrency } from "@/lib/platformMoney";

type PlanPrices = Record<string, number>;
type PlanType = { id?: string; name: string; description: string; usersPerAp: number; defaultUsers: number };
const PRICE_FIELDS: [string, string][] = [
  ["router", "MikroTik router ({c})"],
  ["accessPoint", "Access point ({c} each)"],
  ["poeSwitch", "PoE switch ({c} each)"],
  ["apsPerSwitch", "Access points per switch"],
  ["cablePerMeter", "Cable ({c} per metre)"],
  ["cableMetersPerAp", "Cable run (metres) for each access point and link device"],
  ["patchCable", "Short cable 2-3 m ({c} each; 0 = not on the invoice)"],
  ["patchPerAp", "Short cables per access point"],
  ["poe", "PoE adapter ({c} each, one per access point; 0 = not on the invoice)"],
  ["outdoorReachMeters", "Metres one outdoor access point covers"],
  ["apReachMeters", "Metres one indoor access point reaches"],
  ["maxCableMeters", "Longest cable run indoors (metres)"],
  ["p2pLink", "Point-to-point device ({c} each; 0 = after survey)"],
  ["p2mpDevice", "Point-to-multipoint device ({c} each; 0 = not offered)"],
  ["sectorDevice", "120° sector device ({c} each; 0 = not offered)"],
  ["omniDevice", "360° omni device ({c} each; 0 = not offered)"],
  ["outdoorAccessPoint", "Outdoor access point ({c} each; 0 = same as access point)"],
  ["starlinkMini", "Starlink Mini kit with mount ({c}; 0 = not offered)"],
  ["starlinkStandard", "Starlink Standard kit with mount ({c}; 0 = not offered)"],
  ["starlinkMiniMaxUsers", "\"Choose for me\" picks Starlink Mini up to (users)"],
  ["powerBackup", "Power backup / UPS ({c} each; 0 = not offered)"],
  ["polePerAp", "Pole or mount per outdoor access point ({c}; 0 = not offered)"],
  ["transport", "Transport to the site ({c} once; 0 = not on the invoice)"],
  ["installPerAp", "Installation ({c} per access point)"],
  ["setupFee", "Setup and configuration ({c})"],
  ["validDays", "Invoice valid for (days)"],
];
type Faq = { id?: string; q: string; a: string };
type Site = {
  faq: Faq[];
  planPrices: PlanPrices; examplePrices?: boolean;
  planTypes: PlanType[];
  planSubs?: { id?: string; name: string; price: number }[];
  pricing: { freeMonths: number; percent: number | null; monthlyFee: number | null };
  charging: boolean;
  chargingSince: number | null;
  siteBlock: { charging: boolean; since: number | null; price: number; freeDays: number };
};

export default function WebsitePage() {
  usePlatformCurrency(); // re-render once the platform currency is known
  const { data, error, reload } = useApi<Site>("/api/super/site", 60000);
  const [pricing, setPricing] = useState({ freeMonths: "1" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [faq, setFaq] = useState<Faq[]>([]);
  const [planPrices, setPlanPrices] = useState<Record<string, string>>({});
  const [planTypes, setPlanTypes] = useState<PlanType[]>([]);
  const [planSubs, setPlanSubs] = useState<{ id?: string; name: string; price: string }[]>([]);
  const [blockPlan, setBlockPlan] = useState({ price: "5", freeDays: "14" });

  useEffect(() => {
    if (!data || loaded) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fill the form once from the server
    setFaq(data.faq ?? []);
    setPlanPrices(Object.fromEntries(Object.entries(data.planPrices ?? {}).map(([k, v]) => [k, String(v)])));
    setPlanTypes(data.planTypes ?? []);
    setPlanSubs((data.planSubs ?? []).map((x) => ({ ...x, price: String(x.price) })));
    setPricing({ freeMonths: String(data.pricing.freeMonths) });
    setBlockPlan({ price: String(data.siteBlock.price), freeDays: String(data.siteBlock.freeDays) });
    setLoaded(true);
  }, [data, loaded]);

  async function post(body: Record<string, unknown>, done: string) {
    setBusy(true);
    setMessage(null);
    try {
      await api("/api/super/site", { method: "POST", body: JSON.stringify(body) });
      setMessage({ ok: true, text: done });
      await reload();
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const save = () =>
    post(
      { action: "save", faq,
        planPrices: Object.fromEntries(Object.entries(planPrices).map(([k, v]) => [k, Number(v)])),
        planSubs: planSubs.map((x) => ({ ...x, price: Number(x.price) })),
        planTypes: planTypes.map((t) => ({ ...t, usersPerAp: Number(t.usersPerAp), defaultUsers: Number(t.defaultUsers) })),
        pricing: { freeMonths: Number(pricing.freeMonths) } },
      "Saved. The landing page shows the change the next time it opens.",
    );

  async function setCharging(on: boolean) {
    const ask = on
      ? "Start charging businesses?\n\nEvery business that has not paid gets a fresh free trial from today. When it ends they must pay, or their Wi-Fi login page is switched off after 7 more days."
      : "Make HotspotPro free for every business?\n\nNobody will be asked to pay and no business will be locked for not paying.";
    if ((await askConfirm(ask))) void post({ action: "charging", on }, on ? "Charging is on. Unpaid businesses start a fresh free trial today." : "HotspotPro is now free for every business.");
  }

  async function setBlockCharging(on: boolean) {
    const days = Number(blockPlan.freeDays) || 0;
    const ask = on
      ? `Start charging for Site blocking?\n\nEvery business keeps it free for ${days} more day${days === 1 ? "" : "s"} from today. After that it only works for businesses that pay ${blockPlan.price} a month.`
      : "Make Site blocking free for every business?\n\nIt works for everyone again, paid or not.";
    if ((await askConfirm(ask)))
      void post(
        { action: "siteblock", on, price: Number(blockPlan.price), freeDays: days },
        on ? `Site blocking is charged. Everyone has ${days} free day${days === 1 ? "" : "s"} from today.` : "Site blocking is free for every business.",
      );
  }

  if (!data || !loaded) return <Loading error={error} />;

  const free = Number(pricing.freeMonths) || 0;
  const { percent, monthlyFee: fee } = data.pricing;
  const after = [percent === null ? "" : `${percent}% of your sales`, fee === null ? "" : `${platformMoney(fee)} a router each month`].filter(Boolean).join(", or ");

  return (
    <div className="space-y-6">
      {message && <p className={`rounded-lg px-4 py-3 text-sm ${message.ok ? "bg-tint text-ink" : "bg-red-50 text-red-700"}`}>{message.text}</p>}

      <Card
        title="Charge businesses"
        subtitle="Off: HotspotPro is free for every business. Nobody pays and no Wi-Fi is locked for not paying."
      >
        <div className="flex flex-wrap items-center gap-4">
          <Toggle on={data.charging} onChange={setCharging} label="Charge businesses" testId="charging-toggle" />
          {data.charging ? (
            <p className="text-sm text-ink">
              <Badge tone="amber">Charging is on</Badge>{" "}
              {data.chargingSince ? `since ${when(new Date(data.chargingSince).toISOString())}. ` : ""}Businesses that have not paid get a free trial counted from then.
            </p>
          ) : (
            <p className="text-sm text-ink">
              <Badge tone="green">Free for everyone</Badge> Business dashboards say &quot;HotspotPro is free for now&quot; and hide Renew.
            </p>
          )}
        </div>
      </Card>

      <Card
        title="Site blocking add-on"
        subtitle="Businesses block websites (and adult sites) on their WiFi. Off: free for everyone. On: free days for everyone from that moment, then only for businesses that pay."
      >
        <div className="flex flex-wrap items-end gap-4">
          <Toggle on={data.siteBlock.charging} onChange={setBlockCharging} label="Charge for Site blocking" testId="siteblock-toggle" />
          <label className="block text-sm font-semibold text-ink">
            Price a month ({currencyLabel()})
            <input type="number" min={0.5} step={0.5} className={`${inputClass} mt-1 w-32`} value={blockPlan.price} onChange={(e) => setBlockPlan((p) => ({ ...p, price: e.target.value }))} data-testid="siteblock-price" />
          </label>
          <label className="block text-sm font-semibold text-ink">
            Free days when charging starts
            <input type="number" min={0} max={365} className={`${inputClass} mt-1 w-32`} value={blockPlan.freeDays} onChange={(e) => setBlockPlan((p) => ({ ...p, freeDays: e.target.value }))} data-testid="siteblock-free-days" />
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={() => void post({ action: "siteblock", price: Number(blockPlan.price), freeDays: Number(blockPlan.freeDays) }, "Site blocking price saved.")}
            className="h-10 rounded-lg border border-line px-4 text-sm font-semibold text-ink hover:bg-soft-2 disabled:opacity-60"
            data-testid="siteblock-save"
          >
            Save price
          </button>
        </div>
        <p className="mt-3 text-sm text-ink">
          {data.siteBlock.charging ? (
            <>
              <Badge tone="amber">Charged</Badge>{" "}
              {data.siteBlock.since
                ? `since ${when(new Date(data.siteBlock.since).toISOString())}. Free days end ${when(new Date(data.siteBlock.since + data.siteBlock.freeDays * 86400000).toISOString())}.`
                : ""}
            </>
          ) : (
            <>
              <Badge tone="green">Free for everyone</Badge> Businesses use it without paying until you switch charging on.
            </>
          )}
        </p>
      </Card>

      <Card title="Pricing on the landing page" subtitle="What the Pricing section says. While charging is off it also says HotspotPro is free for now.">
        <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
          <label className="block text-sm font-semibold text-ink">
            Free months for new businesses
            <input type="number" min={0} max={24} className={`${inputClass} mt-1`} value={pricing.freeMonths} onChange={(e) => setPricing((p) => ({ ...p, freeMonths: e.target.value }))} data-testid="free-months" />
          </label>
          <p className="text-sm text-ink" data-testid="flat-price">
            Then <strong>{after}</strong>.{" "}
            <Link href="/super-admin/receive-payments" className="font-semibold underline">Change the prices</Link>
          </p>
        </div>
        <p className="mt-3 text-sm text-muted">
          The landing page will say: &quot;Free for {free} month{free === 1 ? "" : "s"}. Then {after}.&quot;
        </p>
      </Card>

      <Card title="Hotspot Plan" subtitle="The public cost estimator at /hotspot-plan. Visitors pick a kind of hotspot and how many people use it at once; it works out the equipment and the expected total from these prices, then gives a numbered invoice. Switch it on under Landing menu once these prices are yours. Invoices people make are under Hotspot plans.">
        <p className="text-sm font-semibold text-ink">Prices</p>
        {data.examplePrices && <p className="mt-1 rounded-lg bg-tint px-3 py-2 text-sm" data-testid="plan-example">These are example prices, and the page tells visitors so. Put in your own and save.</p>}
        <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PRICE_FIELDS.map(([key, rawLabel]) => [key, rawLabel.replace("{c}", currencyLabel())]).map(([key, label]) => (
            <label key={key} className="block text-sm text-ink">
              {label}
              <input type="number" min={0} step="any" className={`${inputClass} mt-1`} value={planPrices[key] ?? ""} onChange={(e) => setPlanPrices((p) => ({ ...p, [key]: e.target.value }))} data-testid={`plan-price-${key}`} />
            </label>
          ))}
        </div>
        <p className="mt-6 text-sm font-semibold text-ink">Kinds of hotspot</p>
        <p className="text-xs text-muted">&quot;Users per access point&quot; decides how many access points a plan needs. &quot;Usual users&quot; is where the slider starts.</p>
        <div className="mt-2 space-y-2">
          {planTypes.map((t, i) => (
            <div key={t.id ?? `pt-${i}`} className="grid gap-2 rounded-lg border border-line p-3 md:grid-cols-[1fr_2fr]" data-testid="plan-type-row">
              <input className={inputClass} placeholder="Name, e.g. Hostel" maxLength={60} value={t.name} onChange={(e) => setPlanTypes((l) => l.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              <input className={inputClass} placeholder="Short description" maxLength={200} value={t.description} onChange={(e) => setPlanTypes((l) => l.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} />
              <div className="flex flex-wrap items-center gap-3 md:col-span-2">
              <label className="flex items-center gap-2 whitespace-nowrap text-xs text-muted">Users per access point<input type="number" min={1} className={`${inputClass} w-20`} value={t.usersPerAp} onChange={(e) => setPlanTypes((l) => l.map((x, j) => (j === i ? { ...x, usersPerAp: Number(e.target.value) } : x)))} /></label>
              <label className="flex items-center gap-2 whitespace-nowrap text-xs text-muted">Usual users<input type="number" min={1} className={`${inputClass} w-24`} value={t.defaultUsers} onChange={(e) => setPlanTypes((l) => l.map((x, j) => (j === i ? { ...x, defaultUsers: Number(e.target.value) } : x)))} /></label>
              <button type="button" className={quietButton} aria-label="Remove type" disabled={planTypes.length <= 1} onClick={() => confirmThen(`Remove ${t.name || "this kind of hotspot"}? It is gone once you save.`, "Remove", () => setPlanTypes((l) => l.filter((_, j) => j !== i)))}><Trash2 size={14} /> Remove</button>
              </div>
            </div>
          ))}
          {planTypes.length < 20 && (
            <button type="button" className={`${quietButton} inline-flex items-center gap-1.5`} onClick={() => setPlanTypes((l) => [...l, { name: "", description: "", usersPerAp: 20, defaultUsers: 50 }])}>
              <Plus size={14} /> Add a kind of hotspot
            </button>
          )}
        </div>
        <p className="mt-6 text-sm font-semibold text-ink">Starlink monthly subscriptions</p>
        <p className="text-xs text-muted">People with a Starlink in their plan can add one of these to the invoice.</p>
        <div className="mt-2 space-y-2">
          {planSubs.map((x, i) => (
            <div key={x.id ?? `sub-${i}`} className="flex flex-wrap items-center gap-2" data-testid="plan-sub-row">
              <input className={`${inputClass} min-w-0 flex-1`} placeholder="Name, e.g. Starlink monthly subscription" maxLength={80} value={x.name} onChange={(e) => setPlanSubs((l) => l.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} />
              <label className="flex items-center gap-2 whitespace-nowrap text-xs text-muted">{currencyLabel()} a month<input type="number" min={0} step="any" className={`${inputClass} w-28`} value={x.price} onChange={(e) => setPlanSubs((l) => l.map((y, j) => (j === i ? { ...y, price: e.target.value } : y)))} /></label>
              <button type="button" className={quietButton} aria-label="Remove subscription" onClick={() => confirmThen(`Remove ${x.name || "this subscription"}? It is gone once you save.`, "Remove", () => setPlanSubs((l) => l.filter((_, j) => j !== i)))}><Trash2 size={14} /> Remove</button>
            </div>
          ))}
          {planSubs.length < 10 && (
            <button type="button" className={`${quietButton} inline-flex items-center gap-1.5`} onClick={() => setPlanSubs((l) => [...l, { name: "Starlink monthly subscription", price: "" }])}>
              <Plus size={14} /> Add a subscription
            </button>
          )}
        </div>
      </Card>

      <Card title="FAQ" subtitle="Questions and answers on the landing page. Switch the section on or off under Landing menu.">
        <div className="space-y-2">
          {faq.map((f, i) => (
            <div key={f.id ?? `fq-${i}`} className="rounded-lg border border-line p-3" data-testid="faq-row">
              <div className="flex gap-2">
                <input className={`${inputClass} font-semibold`} placeholder="Question" maxLength={200} value={f.q} onChange={(e) => setFaq((l) => l.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)))} />
                <button type="button" className={quietButton} aria-label="Move up" disabled={i === 0} onClick={() => setFaq((l) => { const n = [...l]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })}><ArrowUp size={14} /></button>
                <button type="button" className={quietButton} aria-label="Remove question" onClick={() => confirmThen(`Remove ${f.q ? `the question "${f.q}"` : "this question"}? It is gone once you save.`, "Remove", () => setFaq((l) => l.filter((_, j) => j !== i)))}><Trash2 size={14} /></button>
              </div>
              <textarea className={`${inputClass} mt-2 h-20 py-2`} placeholder="Answer" maxLength={2000} value={f.a} onChange={(e) => setFaq((l) => l.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)))} />
            </div>
          ))}
          {faq.length < 40 && (
            <button type="button" className={`${quietButton} inline-flex items-center gap-1.5`} onClick={() => setFaq((l) => [...l, { q: "", a: "" }])} data-testid="add-faq">
              <Plus size={14} /> Add a question
            </button>
          )}
        </div>
      </Card>

      <div className="flex items-center gap-3">
        <button type="button" className={primaryButton} disabled={busy} onClick={save} data-testid="site-save">Save website settings</button>
      </div>
    </div>
  );
}
