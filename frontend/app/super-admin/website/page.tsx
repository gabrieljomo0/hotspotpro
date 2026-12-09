"use client";

// Super admin → Website. Choose which menu items show on the landing page, add menu items for
// pages still to come (marked "Coming soon"), set the pricing shown, and switch charging
// businesses on or off (off = HotspotPro is free for every business).

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";

import { Badge, Card, Loading, api, inputClass, primaryButton, quietButton, useApi, when } from "../ui";

type CustomNav = { id?: string; label: string; url: string; show: boolean; comingSoon: boolean };
type TeamMember = { id?: string; name: string; role: string; photoUrl?: string; bio?: string };
type Support = { whatsapp?: string; email?: string; phone?: string; hours?: string };
type Team = { id?: string; name: string; members: TeamMember[] };
type Topic = { id?: string; label: string };
type PlanPrices = Record<string, number>;
type PlanType = { id?: string; name: string; description: string; usersPerAp: number; defaultUsers: number };
const PRICE_FIELDS: [string, string][] = [
  ["router", "MikroTik router (GH₵)"],
  ["accessPoint", "Access point (GH₵ each)"],
  ["poeSwitch", "PoE switch (GH₵ each)"],
  ["apsPerSwitch", "Access points per switch"],
  ["cablePerMeter", "Cable (GH₵ per metre)"],
  ["cableMetersPerAp", "Cable metres per access point"],
  ["installPerAp", "Installation (GH₵ per access point)"],
  ["setupFee", "Setup and configuration (GH₵)"],
  ["validDays", "Invoice valid for (days)"],
];
type Faq = { id?: string; q: string; a: string };
type Site = {
  faq: Faq[];
  shopUrl: string;
  planPrices: PlanPrices;
  planTypes: PlanType[];
  teams: Team[];
  topics: Topic[];
  support: Support;
  nav: Record<string, boolean>;
  navItems: { key: string; label: string }[];
  customNav: CustomNav[];
  pricing: { freeMonths: number; feePercent: number };
  charging: boolean;
  chargingSince: number | null;
};

function Toggle({ on, onChange, label, testId }: { on: boolean; onChange: (v: boolean) => void; label: string; testId?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      data-testid={testId}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${on ? "bg-primary" : "bg-line-strong"}`}
    >
      <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition ${on ? "translate-x-5" : "translate-x-0.5"}`} />
    </button>
  );
}

export default function WebsitePage() {
  const { data, error, reload } = useApi<Site>("/api/super/site", 60000);
  const [nav, setNav] = useState<Record<string, boolean>>({});
  const [custom, setCustom] = useState<CustomNav[]>([]);
  const [pricing, setPricing] = useState({ freeMonths: "1", feePercent: "3" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [teams, setTeams] = useState<Team[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [shopUrl, setShopUrl] = useState("");
  const [faq, setFaq] = useState<Faq[]>([]);
  const [planPrices, setPlanPrices] = useState<Record<string, string>>({});
  const [planTypes, setPlanTypes] = useState<PlanType[]>([]);
  const [support, setSupport] = useState<Support>({});

  useEffect(() => {
    if (!data || loaded) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fill the form once from the server
    setNav(data.nav);
    setCustom(data.customNav);
    setTeams(data.teams ?? []);
    setTopics(data.topics ?? []);
    setShopUrl(data.shopUrl ?? "");
    setFaq(data.faq ?? []);
    setPlanPrices(Object.fromEntries(Object.entries(data.planPrices ?? {}).map(([k, v]) => [k, String(v)])));
    setPlanTypes(data.planTypes ?? []);
    setSupport(data.support ?? {});
    setPricing({ freeMonths: String(data.pricing.freeMonths), feePercent: String(data.pricing.feePercent) });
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
      { action: "save", nav, customNav: custom, teams, topics, support, shopUrl, faq,
        planPrices: Object.fromEntries(Object.entries(planPrices).map(([k, v]) => [k, Number(v)])),
        planTypes: planTypes.map((t) => ({ ...t, usersPerAp: Number(t.usersPerAp), defaultUsers: Number(t.defaultUsers) })),
        pricing: { freeMonths: Number(pricing.freeMonths), feePercent: Number(pricing.feePercent) } },
      "Saved. The landing page shows the change the next time it opens.",
    );

  function setCharging(on: boolean) {
    const ask = on
      ? "Start charging businesses?\n\nEvery business that has not paid gets a fresh free trial from today. When it ends they must pay, or their Wi-Fi login page is switched off after 7 more days."
      : "Make HotspotPro free for every business?\n\nNobody will be asked to pay and no business will be locked for not paying.";
    if (window.confirm(ask)) void post({ action: "charging", on }, on ? "Charging is on. Unpaid businesses start a fresh free trial today." : "HotspotPro is now free for every business.");
  }

  const moveCustom = (i: number, d: -1 | 1) =>
    setCustom((list) => {
      const j = i + d;
      if (j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  if (!data || !loaded) return <Loading error={error} />;

  const free = Number(pricing.freeMonths) || 0;
  const fee = Number(pricing.feePercent) || 0;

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

      <Card title="Landing page menu" subtitle="Switch a menu item off to hide it (and its section) from the landing page.">
        <ul className="divide-y divide-line">
          {data.navItems.map((item) => (
            <li key={item.key} className="flex items-center justify-between py-3">
              <span className="text-sm font-semibold text-ink">{item.label}</span>
              <Toggle on={nav[item.key] !== false} onChange={(v) => setNav((n) => ({ ...n, [item.key]: v }))} label={`Show ${item.label}`} testId={`nav-${item.key}`} />
            </li>
          ))}
        </ul>

        <div className="mt-6 border-t border-line pt-5">
          <label className="block max-w-xl text-sm font-semibold text-ink">
            Shop address
            <span className="block text-xs font-normal text-muted">Your e-commerce site, e.g. https://shop.yoursite.com. Empty: Shop shows a &quot;Soon&quot; tag.</span>
            <input className={`${inputClass} mt-1`} placeholder="https://…" value={shopUrl} onChange={(e) => setShopUrl(e.target.value)} data-testid="shop-url" />
          </label>
        </div>

        <div className="mt-6 border-t border-line pt-5">
          <p className="text-sm font-semibold text-ink">More menu items</p>
          <p className="text-xs text-muted">
            For pages still to come (Shop, Book us, Support…) or any link. With no address, or with &quot;Coming soon&quot; ticked, it shows a &quot;Soon&quot; tag and does not open anything.
          </p>
          <div className="mt-3 space-y-2">
            {custom.map((c, i) => (
              <div key={c.id ?? `new-${i}`} className="flex flex-wrap items-center gap-2 rounded-lg border border-line p-3" data-testid="custom-nav">
                <input className={`${inputClass} w-40`} placeholder="Name, e.g. Shop" maxLength={30} value={c.label} onChange={(e) => setCustom((l) => l.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                <input className={`${inputClass} min-w-[200px] flex-1`} placeholder="Address: /shop or https://… (empty = coming soon)" value={c.url} onChange={(e) => setCustom((l) => l.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
                <label className="flex items-center gap-1.5 text-sm">
                  <input type="checkbox" checked={c.comingSoon} onChange={(e) => setCustom((l) => l.map((x, j) => (j === i ? { ...x, comingSoon: e.target.checked } : x)))} />
                  Coming soon
                </label>
                <span className="flex items-center gap-1.5 text-sm">
                  Show <Toggle on={c.show} onChange={(v) => setCustom((l) => l.map((x, j) => (j === i ? { ...x, show: v } : x)))} label={`Show ${c.label || "link"}`} />
                </span>
                <button type="button" className={quietButton} aria-label="Move up" disabled={i === 0} onClick={() => moveCustom(i, -1)}><ArrowUp size={14} /></button>
                <button type="button" className={quietButton} aria-label="Move down" disabled={i === custom.length - 1} onClick={() => moveCustom(i, 1)}><ArrowDown size={14} /></button>
                <button type="button" className={quietButton} aria-label="Remove" onClick={() => setCustom((l) => l.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
              </div>
            ))}
            {custom.length < 12 && (
              <button type="button" className={quietButton} onClick={() => setCustom((l) => [...l, { label: "", url: "", show: true, comingSoon: true }])} data-testid="add-custom-nav">
                <Plus size={14} /> Add a menu item
              </button>
            )}
          </div>
        </div>
      </Card>

      <Card title="Pricing on the landing page" subtitle="What the Pricing section says. While charging is off it also says HotspotPro is free for now.">
        <div className="grid max-w-xl gap-4 sm:grid-cols-2">
          <label className="block text-sm font-semibold text-ink">
            Free months for new businesses
            <input type="number" min={0} max={24} className={`${inputClass} mt-1`} value={pricing.freeMonths} onChange={(e) => setPricing((p) => ({ ...p, freeMonths: e.target.value }))} data-testid="free-months" />
          </label>
          <label className="block text-sm font-semibold text-ink">
            Then a fee of (% of sales)
            <input type="number" min={0} max={50} step={0.5} className={`${inputClass} mt-1`} value={pricing.feePercent} onChange={(e) => setPricing((p) => ({ ...p, feePercent: e.target.value }))} data-testid="fee-percent" />
          </label>
        </div>
        <p className="mt-3 text-sm text-muted">
          The landing page will say: &quot;Free for {free} month{free === 1 ? "" : "s"}. Then {fee}% of your sales.&quot; The examples table is worked out from these.
        </p>
      </Card>

      <Card title="Team & Support page" subtitle="The public page at /team, linked from the landing page footer. Switch it on or off with Team & Support in the menu list above. Empty fields are not shown.">
        <p className="text-sm font-semibold text-ink">How people reach support</p>
        <div className="mt-2 grid max-w-3xl gap-3 sm:grid-cols-2">
          <input className={inputClass} placeholder="WhatsApp number, e.g. 024 123 4567" value={support.whatsapp ?? ""} onChange={(e) => setSupport((s) => ({ ...s, whatsapp: e.target.value }))} data-testid="support-whatsapp" />
          <input className={inputClass} placeholder="Phone for calls" value={support.phone ?? ""} onChange={(e) => setSupport((s) => ({ ...s, phone: e.target.value }))} />
          <input className={inputClass} placeholder="Support email" value={support.email ?? ""} onChange={(e) => setSupport((s) => ({ ...s, email: e.target.value }))} />
          <input className={inputClass} placeholder="Hours, e.g. Mon–Sat, 8am–8pm" value={support.hours ?? ""} onChange={(e) => setSupport((s) => ({ ...s, hours: e.target.value }))} />
        </div>

        <p className="mt-6 text-sm font-semibold text-ink">Teams</p>
        <p className="text-xs text-muted">Add as many teams as you like (Support, Installers, Trainers…), each with its own people. A team with nobody in it is not shown.</p>
        <div className="mt-3 space-y-4">
          {teams.map((t, ti) => {
            const setMembers = (fn: (m: TeamMember[]) => TeamMember[]) => setTeams((l) => l.map((x, j) => (j === ti ? { ...x, members: fn(x.members) } : x)));
            return (
              <div key={t.id ?? `team-${ti}`} className="rounded-lg border border-line-strong p-4" data-testid="team">
                <div className="flex flex-wrap items-center gap-2">
                  <input className={`${inputClass} max-w-xs font-semibold`} placeholder="Team name, e.g. Support team" maxLength={60} value={t.name} onChange={(e) => setTeams((l) => l.map((x, j) => (j === ti ? { ...x, name: e.target.value } : x)))} data-testid="team-name" />
                  <button type="button" className={quietButton} aria-label="Move team up" disabled={ti === 0} onClick={() => setTeams((l) => { const n = [...l]; [n[ti - 1], n[ti]] = [n[ti], n[ti - 1]]; return n; })}><ArrowUp size={14} /></button>
                  <button type="button" className={quietButton} onClick={() => { if (window.confirm(`Remove the team "${t.name || "this team"}" and its people?`)) setTeams((l) => l.filter((_, j) => j !== ti)); }}><Trash2 size={14} /> Remove team</button>
                </div>
                <div className="mt-3 space-y-2">
                  {t.members.map((m, i) => (
                    <div key={m.id ?? `new-${i}`} className="grid gap-2 rounded-lg border border-line p-3 md:grid-cols-[1fr_1fr_1fr_auto]" data-testid="team-member">
                      <input className={inputClass} placeholder="Name" maxLength={80} value={m.name} onChange={(e) => setMembers((l) => l.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                      <input className={inputClass} placeholder="Role, e.g. Support lead" maxLength={80} value={m.role} onChange={(e) => setMembers((l) => l.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)))} />
                      <input className={inputClass} placeholder="Photo link (optional)" value={m.photoUrl ?? ""} onChange={(e) => setMembers((l) => l.map((x, j) => (j === i ? { ...x, photoUrl: e.target.value } : x)))} />
                      <span className="flex gap-1">
                        <button type="button" className={quietButton} aria-label="Move up" disabled={i === 0} onClick={() => setMembers((l) => { const n = [...l]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })}><ArrowUp size={14} /></button>
                        <button type="button" className={quietButton} aria-label="Remove person" onClick={() => setMembers((l) => l.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
                      </span>
                      <input className={`${inputClass} md:col-span-4`} placeholder="One line about them (optional)" maxLength={400} value={m.bio ?? ""} onChange={(e) => setMembers((l) => l.map((x, j) => (j === i ? { ...x, bio: e.target.value } : x)))} />
                    </div>
                  ))}
                  {t.members.length < 40 && (
                    <button type="button" className={quietButton} onClick={() => setMembers((l) => [...l, { name: "", role: "" }])} data-testid="add-team-member">
                      <Plus size={14} /> Add a person
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {teams.length < 20 && (
            <button type="button" className={quietButton} onClick={() => setTeams((l) => [...l, { name: "", members: [] }])} data-testid="add-team">
              <Plus size={14} /> Add a team
            </button>
          )}
        </div>
      </Card>

      <Card title="Hotspot Plan" subtitle="The public cost estimator at /hotspot-plan. Visitors pick a kind of hotspot and how many people use it at once; it works out the equipment and the expected total from these prices, then gives a numbered invoice. Switch it on with Hotspot Plan in the menu list above once these prices are yours. Invoices people make are under Hotspot plans.">
        <p className="text-sm font-semibold text-ink">Prices</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PRICE_FIELDS.map(([key, label]) => (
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
              <button type="button" className={quietButton} aria-label="Remove type" disabled={planTypes.length <= 1} onClick={() => setPlanTypes((l) => l.filter((_, j) => j !== i))}><Trash2 size={14} /> Remove</button>
              </div>
            </div>
          ))}
          {planTypes.length < 20 && (
            <button type="button" className={quietButton} onClick={() => setPlanTypes((l) => [...l, { name: "", description: "", usersPerAp: 20, defaultUsers: 50 }])}>
              <Plus size={14} /> Add a kind of hotspot
            </button>
          )}
        </div>
      </Card>

      <Card title="FAQ" subtitle="Questions and answers on the landing page. Switch the section on or off with FAQ in the menu list above.">
        <div className="space-y-2">
          {faq.map((f, i) => (
            <div key={f.id ?? `fq-${i}`} className="rounded-lg border border-line p-3" data-testid="faq-row">
              <div className="flex gap-2">
                <input className={`${inputClass} font-semibold`} placeholder="Question" maxLength={200} value={f.q} onChange={(e) => setFaq((l) => l.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)))} />
                <button type="button" className={quietButton} aria-label="Move up" disabled={i === 0} onClick={() => setFaq((l) => { const n = [...l]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })}><ArrowUp size={14} /></button>
                <button type="button" className={quietButton} aria-label="Remove question" onClick={() => setFaq((l) => l.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
              </div>
              <textarea className={`${inputClass} mt-2 h-20 py-2`} placeholder="Answer" maxLength={2000} value={f.a} onChange={(e) => setFaq((l) => l.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)))} />
            </div>
          ))}
          {faq.length < 40 && (
            <button type="button" className={quietButton} onClick={() => setFaq((l) => [...l, { q: "", a: "" }])} data-testid="add-faq">
              <Plus size={14} /> Add a question
            </button>
          )}
        </div>
      </Card>

      <Card title="Subscribe page" subtitle="The public page at /subscribe. People leave their name and WhatsApp or email and tick what they want to hear about. Switch it on or off with Subscribe in the menu list above. See who signed up under Subscribers.">
        <p className="text-sm font-semibold text-ink">What people can subscribe to</p>
        <div className="mt-2 max-w-xl space-y-2">
          {topics.map((t, i) => (
            <div key={t.id ?? `topic-${i}`} className="flex gap-2" data-testid="topic">
              <input className={inputClass} placeholder="e.g. New Twi courses" maxLength={60} value={t.label} onChange={(e) => setTopics((l) => l.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
              <button type="button" className={quietButton} aria-label="Remove topic" onClick={() => setTopics((l) => l.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
            </div>
          ))}
          {topics.length < 20 && (
            <button type="button" className={quietButton} onClick={() => setTopics((l) => [...l, { label: "" }])} data-testid="add-topic">
              <Plus size={14} /> Add a topic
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
