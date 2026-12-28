// The country chosen at sign-up, phone numbers from other countries, and withdrawals to that country's companies.
// Run: npx tsx scripts/signup-country-test.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hotspotpro-signupcountry-"));
process.env.HOTSPOTPRO_RADIUS = "off";
process.env.HOTSPOTPRO_SESSION_SECRET ||= "test-secret-test-secret-test-secret";
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail).slice(0, 400)}`}`); };

(async () => {
  globalThis.fetch = (async () => new Response("{}")) as typeof fetch;
  const st = await import("../src/server/store");
  const { region } = await import("../src/server/region");
  const { toInternational } = await import("../src/server/sms");
  const ref = await import("../src/server/referrals");
  const register = await import("../src/routes/api/auth/register/route");
  let n = 0;
  const join = async (body: Record<string, unknown>) => {
    n += 1;
    const email = `owner${n}@x.test`;
    const r = await register.POST(new Request("http://localhost/api/auth/register", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `10.0.0.${n}` }, body: JSON.stringify({ name: "Test Owner", businessName: "Net", password: "a-good-password", email, ...body }) }));
    return { status: r.status, account: st.findAccountByEmail(email) };
  };
  const countryOf = (tenantId: string) => st.withTenant(tenantId, () => region().country);

  await join({}); // the super admin
  const gh = await join({ country: "Ghana", phone: "0241234567" });
  const ke = await join({ country: "Kenya", phone: "0712345678" });
  const tg = await join({ country: "Togo", phone: "90123456" });
  const old = await join({ phone: "0209876543" });
  check("the chosen country is saved for the business", countryOf(gh.account!.tenantId) === "Ghana" && countryOf(ke.account!.tenantId) === "Kenya" && countryOf(tg.account!.tenantId) === "Togo");
  check("no country still works, as Ghana", old.status === 200 && countryOf(old.account!.tenantId) === "Ghana" && old.account!.phone === "0209876543");
  check("a made-up country is refused", (await join({ country: "Atlantis" })).status === 400);
  check("a Ghana number stays as typed, others get their country code", gh.account!.phone === "0241234567" && ke.account!.phone === "+254712345678" && tg.account!.phone === "+22890123456", [gh.account!.phone, ke.account!.phone, tg.account!.phone]);
  check("they still sign in with the number as they know it", st.findAccountByLogin("0712345678")?.id === ke.account!.id);
  check("the 0 stays in Côte d'Ivoire, Benin and Congo only", toInternational("0712345678", "225") === "2250712345678" && toInternational("0190123456", "229") === "2290190123456" && toInternational("061234567", "242") === "242061234567" && toInternational("0712345678", "254") === "254712345678" && toInternational("0241234567", "233") === "233241234567");

  // Withdrawals: give each business some earnings, then ask.
  const ask = (tenantId: string, method: string, account: string) => {
    st.updateTenant(tenantId, { referralWithdrawals: [], referralEarnings: [{ id: "e1", at: new Date().toISOString(), fromTenantId: "x", fromName: "X", months: 1, paid: 500, commission: 100 }] } as never);
    return ref.requestWithdrawal(tenantId, { amount: 30, method, account, accountName: "Test Owner" });
  };
  const w = (r: ReturnType<typeof ask>) => ("withdrawal" in r && r.withdrawal ? `${r.withdrawal.method}|${r.withdrawal.account}` : (r as { error?: string }).error);
  const g = w(ask(gh.account!.tenantId, "Telecel Cash", "0201234567")), k = w(ask(ke.account!.tenantId, "M-PESA", "0712 345 678")), t = w(ask(tg.account!.tenantId, "Moov Money (Flooz)", "98123456")), b = w(ask(ke.account!.tenantId, "Bank: KCB", "00-1234 5678 90"));
  check("a withdrawal keeps Ghana's number and gives others their country code", g === "Telecel Cash|0201234567" && k === "M-PESA|+254712345678" && t === "Moov Money (Flooz)|+22898123456", [g, k, t]);
  check("a bank account is kept as it is", b === "Bank: KCB|001234567890", b);
  check("a short number, a short account and a bank without a name are refused", [w(ask(ke.account!.tenantId, "M-PESA", "0712")), w(ask(ke.account!.tenantId, "Bank: KCB", "12")), w(ask(ke.account!.tenantId, "Bank: ", "1234567890"))].every((x) => String(x).startsWith("Enter ")));
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
