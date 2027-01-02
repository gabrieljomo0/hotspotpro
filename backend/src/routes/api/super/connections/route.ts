import { NextResponse } from "next/server";
import { aiKeyOnServer, aiSupportConfigured, askAiSupport, checkAiKey } from "@/server/aiSupport";
import { verifyPassword, type Session } from "@/server/auth";
import { billingCurrency, monthlyPrice, monthlyPriceChosen, paystackEnabled, paystackKey, setMonthlyPrice } from "@/server/billing";
import { groupKind, inviteLinks, WELCOME_KINDS, WELCOME_TEXT, welcomeSample, welcomeSettings } from "@/server/groupInvites";
import { EXTRAS, pricing, setPricing } from "@/server/pricing";
import { limited } from "@/server/limit";
import { mailConfig, sendMailDetailed } from "@/server/mail";
import { addPayAccount, payAccountsView, payoutBanks, recheckPayAccounts, removePayAccount, savePayRoutes, whoseAccount } from "@/server/payAccounts";
import { checkPaystackKey } from "@/server/payments";
import { SMS_GATEWAYS, arkeselBalance, senderMax, sendSms, type SmsSettings } from "@/server/sms";
import { giveSms, saveSmsBundles, smsBundles, smsHolders } from "@/server/smsCredit";
import { ORG_ID, saveWhatsApp, sendWhatsApp, whatsappInboxes, whatsappSettings, whatsappTemplates, WHATSAPP_USES, type WhatsAppUse } from "@/server/whatsappSend";
import { isOwnerText, isWordKey, PLATFORM_DAILY, platformTextsView, sampleWords, setPlatformText, setWords, WORDS_MAX, wordsProblem, wordsView } from "@/server/ownerTexts";
import { saveShopPay, shopPay } from "@/server/shop";
import { siteView } from "@/server/siteSettings";
import { addAudit, getState, listAccounts, listTenants, platformSettings, setPlatformSettings, setState, withTenant } from "@/server/store";
import { isDenied, requireSuper } from "@/server/superGuard";
import { keyInfo, readKey, removeKey, saveKey } from "@/server/vault";

// Super admin → Receive payments and Message setup: the platform's own Paystack, SMS and email accounts,
// the subscription price, and what new accounts are sent.
//   GET   what is connected. Keys are never returned, only their last four characters.
//   POST  { action, ... }: see the switch below. Changing where the money goes needs the password again.

const fail = (message: string, status = 400) => NextResponse.json({ message }, { status });
const superAccount = () => listAccounts().find((a) => a.role === "superadmin");

/** The platform's texts use the SMS settings of the super admin's own business. */
function smsSettings(): SmsSettings {
  const me = superAccount();
  return ((me && withTenant(me.tenantId, () => getState("smsSettings")?.value)) ?? {}) as SmsSettings;
}

/** Which kinds of account have a WhatsApp group link. Learners and shop customers have no group. */
function inviteGroups() {
  const links = inviteLinks();
  return Object.fromEntries(WELCOME_KINDS.map((k) => { const g = groupKind(k); return [k, g ? !!links[g] : null]; }));
}

function view() {
  const sms = smsSettings();
  const mail = mailConfig();
  return {
    paystack: { ...keyInfo("paystack", paystackEnabled()), live: paystackKey().startsWith("sk_live_") },
    price: { monthly: monthlyPrice(), chosen: monthlyPriceChosen(), currency: billingCurrency() },
    pricing: { ...pricing(), extraNames: EXTRAS },
    charging: siteView().charging,
    shopPay: shopPay(),
    payAccounts: payAccountsView(),
    sms: {
      enabled: sms.enabled === true,
      gateway: sms.gateway && SMS_GATEWAYS[sms.gateway] ? sms.gateway : "",
      senderId: sms.senderId ?? "",
      saved: Object.fromEntries(Object.entries(SMS_GATEWAYS).map(([id, g]) => {
        const c = sms.creds?.[id];
        return [id, { username: g.user ? c?.username ?? "" : "", last4: (c?.[g.secret] ?? "").slice(-4) }];
      })),
    },
    email: { ...keyInfo("resend", mail.ready), connected: mail.ready, from: mail.from },
    ai: { ...keyInfo("anthropic", aiKeyOnServer()), on: !platformSettings().aiOff },
    welcome: welcomeSettings(),
    welcomeDefaults: WELCOME_TEXT,
    groups: inviteGroups(),
    // Who the platform texts besides new accounts, and the SMS it sells to businesses.
    textBuyers: !platformSettings().textBuyersOff,
    ownerTexts: { daily: PLATFORM_DAILY, texts: platformTextsView(), words: wordsView() },
    smsSale: { bundles: smsBundles(), holders: smsHolders(), currency: billingCurrency(), businesses: listTenants().filter((t) => t.id !== superAccount()?.tenantId).map((t) => ({ id: t.id, name: t.name })) },
    whatsapp: { ...keyInfo("whatsapp", false), ...whatsappSettings(), uses: WHATSAPP_USES },
  };
}

/** The super admin's password, typed again. An answer means "no". */
function passwordProblem(guard: Session, password: unknown): NextResponse | null {
  if (limited(`connections-password|${guard.sub}`, 8, 10 * 60_000)) return fail("Too many tries. Wait a few minutes.", 429);
  const me = listAccounts().find((a) => a.id === guard.sub);
  return me && verifyPassword(String(password ?? ""), me.passwordHash) ? null : fail("Your password is not right.", 403);
}

export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  return NextResponse.json(view(), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const text = (key: string, max: number) => String(body[key] ?? "").trim().slice(0, max);
  const log = (what: string) => addAudit({ type: "settings", text: `${guard.email} ${what}`, actor: guard.email });
  const me = superAccount();
  if (!me) return fail("No super admin account.", 404);

  switch (body.action) {
    case "paystack": {
      const key = text("secretKey", 200);
      const no = passwordProblem(guard, body.password);
      if (no) return no;
      if (key.startsWith("pk_")) return fail("That is the public key. Copy the secret key: it starts with sk_live_.");
      // With a test key anybody could "pay" with Paystack's test cards and get real months.
      if (key.startsWith("sk_test_") && process.env.NODE_ENV === "production") return fail("That is a test key: no real money would reach you. Copy the live secret key, which starts with sk_live_.");
      const checked = await checkPaystackKey(key);
      if (!checked.ok) return fail(checked.message);
      if (checked.currencies.length && !checked.currencies.includes(billingCurrency())) {
        return fail(`This Paystack account receives ${checked.currencies.join(", ")}, but HotspotPro charges in ${billingCurrency()}.`);
      }
      saveKey("paystack", key);
      await recheckPayAccounts();
      log("connected a Paystack account to receive payments");
      break;
    }
    case "paystack-remove": {
      const no = passwordProblem(guard, body.password);
      if (no) return no;
      removeKey("paystack");
      log("disconnected the Paystack account");
      break;
    }
    case "shop-pay": {
      const no = passwordProblem(guard, body.password);
      if (no) return no;
      const r = saveShopPay(body);
      if ("error" in r) return fail(r.error);
      log(`changed where shop buyers send money: ${[r.pay.momo && "MoMo", r.pay.bank && "bank"].filter(Boolean).join(" and ") || "nowhere"}`);
      break;
    }
    // Receiving accounts: which networks and banks there are, whose account a number is, and adding, removing and choosing.
    case "pay-banks": {
      const r = await payoutBanks();
      return "error" in r ? fail(r.error, 502) : NextResponse.json(r);
    }
    case "pay-check": {
      if (limited(`pay-check|${guard.sub}`, 20, 10 * 60_000)) return fail("Too many checks. Wait a few minutes.", 429);
      const r = await whoseAccount(body);
      return "error" in r ? fail(r.error) : NextResponse.json(r);
    }
    case "pay-add": {
      const no = passwordProblem(guard, body.password);
      if (no) return no;
      const r = await addPayAccount(body);
      if ("error" in r) return fail(r.error);
      log(`added the receiving account "${r.account.label}" (${r.account.bank}, ending ${r.account.number.slice(-4)})`);
      break;
    }
    case "pay-remove": {
      const no = passwordProblem(guard, body.password);
      if (no) return no;
      const r = removePayAccount(body.id);
      if ("error" in r) return fail(r.error);
      log(`removed the receiving account "${r.label}"`);
      break;
    }
    case "pay-routes": {
      const no = passwordProblem(guard, body.password);
      if (no) return no;
      const r = savePayRoutes(body.routes);
      if ("error" in r) return fail(r.error);
      log(`chose where money goes: ${r.words}`);
      break;
    }
    case "price": {
      const price = Math.round(Number(body.monthly) * 100) / 100;
      if (!(price >= 0.5 && price <= 1_000_000)) return fail("Enter the price for one month.");
      setMonthlyPrice(price);
      log(`set the subscription price to ${billingCurrency()} ${price} a month for each router`);
      break;
    }
    case "pricing": {
      // The flat price goes first: the flat fee cannot be switched on without one.
      if (body.flatPrice !== undefined && Number(body.flatPrice) !== monthlyPrice()) {
        const price = Math.round(Number(body.flatPrice) * 100) / 100;
        if (!(price >= 0.5 && price <= 1_000_000)) return fail("Enter the flat price for one router.");
        setMonthlyPrice(price);
      } else if (body.flatOn === true && body.flatPrice !== undefined && !monthlyPriceChosen()) setMonthlyPrice(monthlyPrice());
      const r = setPricing(body);
      if ("error" in r) return fail(r.error);
      const p = pricing();
      log(`set how businesses pay: ${p.percentOn ? `${p.percentRate}% of sales` : "share of sales off"}, ${p.flatOn ? `flat fee ${p.currency} ${p.flatPrice} a router` : "flat fee off"}, SMS ${p.smsPercent}% or ${p.smsMonthly} a month, extras ${EXTRAS.map((e) => `${e.label} ${p.extras[e.key]}`).join(", ")}`);
      break;
    }
    case "sms": {
      const gateway = text("gateway", 30);
      const g = Object.hasOwn(SMS_GATEWAYS, gateway) ? SMS_GATEWAYS[gateway] : undefined;
      if (!g) return fail("Choose your SMS company.");
      const old = smsSettings();
      const was = old.creds?.[gateway] ?? {};
      const secret = text("key", 300) || was[g.secret] || "";
      const username = g.user ? text("username", 200) || was.username || "" : "";
      const enabled = body.enabled === true;
      const senderId = text("senderId", senderMax(gateway));
      if (enabled && (!secret || (g.user && !username))) return fail("Paste the key from your SMS company first.");
      if (enabled && gateway === "bulkclix" && !senderId) return fail("Paste the sender ID from BulkClix too. It is the long ID, not the name.");
      if (gateway === "arkesel" && text("key", 300)) {
        const checked = await arkeselBalance(secret);
        if (!checked.ok) return fail(checked.detail);
      }
      withTenant(me.tenantId, () =>
        setState("smsSettings", { ...old, enabled, gateway, senderId, creds: { ...(old.creds ?? {}), [gateway]: { apiKey: "", apiSecret: "", username, [g.secret]: secret } } }, `admin:${me.id}`));
      log(`saved the SMS account (${gateway}, ${enabled ? "on" : "off"})`);
      break;
    }
    case "sms-balance": {
      const sms = smsSettings();
      const key = sms.creds?.arkesel?.apiKey ?? "";
      if (sms.gateway !== "arkesel" || !key) return fail("Only Arkesel shows its balance here.");
      const r = await arkeselBalance(key);
      return r.ok ? NextResponse.json({ sms: r.sms }) : fail(r.detail, 502);
    }
    case "sms-test": {
      const to = text("to", 20);
      if (to.replace(/\D/g, "").length < 9) return fail("Enter your phone number.");
      if (limited(`sms-test|${guard.sub}`, 5, 60_000)) return fail("Wait a minute before testing again.", 429);
      // One of the automatic messages, as somebody would get it: saved, or still being written.
      const own = text("text", WORDS_MAX).replace(/\s+/g, " "), welcome = WELCOME_KINDS.find((k) => `welcome:${k}` === body.message);
      if (body.message !== undefined && !welcome && !isWordKey(body.message)) return fail("Unknown text.");
      const no = own && isWordKey(body.message) ? wordsProblem(body.message, own) : null;
      if (no) return fail(no);
      const words = welcome ? welcomeSample(welcome, own) : isWordKey(body.message) ? sampleWords(body.message, own) : "HotspotPro: test message. Your SMS account works.";
      const r = await withTenant(me.tenantId, () => sendSms(to, words));
      return r.ok ? NextResponse.json({ ok: true }) : fail(r.detail, 502);
    }
    case "email": {
      const from = text("from", 150);
      const key = text("apiKey", 200);
      if (!/^(?:[^<>@"]{1,60}<[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+>|[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)$/.test(from)) return fail("Enter the address emails come from, like HotspotPro <hello@yourdomain.com>.");
      if (/@(gmail|yahoo|hotmail|outlook|icloud)\./i.test(from)) return fail("Resend cannot send from a Gmail, Yahoo or Outlook address. Use an address on your own domain.");
      if (key && !/^re_\w{8,}$/.test(key)) return fail("That is not a Resend API key. It starts with re_.");
      if (!key && !mailConfig().key) return fail("Paste your Resend API key.");
      if (key) saveKey("resend", key);
      setPlatformSettings({ mailFrom: from });
      log("saved the email account");
      break;
    }
    case "email-remove":
      removeKey("resend");
      log("disconnected the email account");
      break;
    case "email-test": {
      if (limited(`email-test|${guard.sub}`, 5, 60_000)) return fail("Wait a minute before testing again.", 429);
      const r = await sendMailDetailed(guard.email || me.email, "HotspotPro test email", "Your HotspotPro email works.\n");
      return r.ok ? NextResponse.json({ ok: true, to: guard.email || me.email }) : fail(r.detail, 502);
    }
    case "ai": {
      const key = text("apiKey", 300);
      if (!/^sk-ant-[\w-]{20,}$/.test(key)) return fail("That is not a Claude API key. It starts with sk-ant-.");
      if (limited(`ai-key|${guard.sub}`, 10, 10 * 60_000)) return fail("Too many tries. Wait a few minutes.", 429);
      const checked = await checkAiKey(key);
      if (!checked.ok) return fail(checked.message);
      saveKey("anthropic", key);
      setPlatformSettings({ aiOff: undefined });
      log("connected AI support");
      break;
    }
    case "ai-remove":
      removeKey("anthropic");
      log("disconnected AI support");
      break;
    case "ai-switch":
      setPlatformSettings({ aiOff: body.on === true ? undefined : true });
      log(`switched AI support ${body.on === true ? "on" : "off"}`);
      break;
    case "ai-test": {
      if (!aiSupportConfigured()) return fail("Connect a key and switch AI support on first.");
      if (limited(`ai-test|${guard.sub}`, 5, 60_000)) return fail("Wait a minute before trying again.", 429);
      return NextResponse.json({ reply: await askAiSupport([{ role: "user", content: "In one sentence: what is a voucher?" }]) });
    }
    case "welcome": {
      const kind = WELCOME_KINDS.find((k) => k === body.kind);
      if (!kind) return fail("Choose who gets the message.");
      const message = text("text", 300).replace(/\s+/g, " ");
      if (message.length < 5) return fail("Write the message first.");
      setPlatformSettings({ welcome: { ...(platformSettings().welcome ?? {}), [kind]: { sms: body.sms === true, email: body.email === true, text: message } } });
      log(`changed the welcome message for new ${kind}s`);
      break;
    }
    case "text-buyers":
      setPlatformSettings({ textBuyersOff: body.on === true ? undefined : true });
      log(`switched texts to online voucher buyers ${body.on === true ? "on" : "off"}`);
      break;
    case "owner-text":
      if (!isOwnerText(body.key)) return fail("Unknown text.");
      setPlatformText(body.key, body.on === true);
      log(`switched the text to business owners "${body.key}" ${body.on === true ? "on" : "off"}`);
      break;
    // The form with every automatic message: { texts: { "welcome:owner": "...", router: "...", ... } }, only the changed ones.
    case "messages": {
      const given = Object.entries((body.texts ?? {}) as Record<string, unknown>).map(([key, v]) => [key, String(v ?? "").replace(/\s+/g, " ").trim().slice(0, WORDS_MAX)] as const);
      if (!given.length) return fail("Nothing was changed.");
      const welcomeOf = (key: string) => WELCOME_KINDS.find((k) => `welcome:${k}` === key);
      // All or nothing: one that is wrong must not leave half of them saved.
      for (const [key, words] of given) {
        if (!welcomeOf(key) && !isWordKey(key)) return fail("Unknown text.");
        const no = !words ? null : words.length < 5 ? "Write the message first." : isWordKey(key) ? wordsProblem(key, words) : null;
        const of = isWordKey(key) ? wordsView().find((w) => w.key === key) : null;
        const name = of ? [platformTextsView().find((t) => t.key === of.of)?.label ?? "Voucher bought online", of.when].filter(Boolean).join(", ") : `New ${key.slice(8)}`;
        if (no) return fail(`${name}: ${no}`);
      }
      const welcome = { ...(platformSettings().welcome ?? {}) };
      for (const [key, words] of given) {
        const kind = welcomeOf(key);
        if (kind) welcome[kind] = { ...welcomeSettings()[kind], text: words || WELCOME_TEXT[kind] };
        else if (isWordKey(key)) setWords(key, words);
      }
      setPlatformSettings({ welcome });
      log(`changed the words of ${given.length} automatic message${given.length === 1 ? "" : "s"}`);
      break;
    }
    case "sms-bundles": {
      const r = saveSmsBundles(body.bundles);
      if ("error" in r) return fail(r.error);
      log(`set the SMS for sale: ${r.bundles.map((b) => `${b.sms} for ${billingCurrency()} ${b.price}`).join(", ") || "none"}`);
      break;
    }
    case "sms-give": {
      const r = giveSms(body.tenantId, body.count, guard.email);
      if ("error" in r) return fail(r.error);
      break;
    }
    // WhatsApp through Arkesel KOVA IQ. The token is checked by asking for the account's WhatsApp numbers.
    case "whatsapp": {
      const org = text("org", 80), token = text("token", 500);
      if (!ORG_ID.test(org)) return fail("Enter the organization ID from KOVA IQ. It looks like org_ab12cd34.");
      if (!token && !readKey("whatsapp")) return fail("Paste the API token from KOVA IQ.");
      if (limited(`whatsapp-key|${guard.sub}`, 10, 10 * 60_000)) return fail("Too many tries. Wait a few minutes.", 429);
      const r = await whatsappInboxes(token || readKey("whatsapp"), org);
      if ("error" in r) return fail(r.error);
      if (token) saveKey("whatsapp", token);
      // Another account has other numbers and templates: choose them again.
      const old = whatsappSettings();
      setPlatformSettings({ whatsapp: org === old.org ? old : { ...old, org, on: false, inbox: "", inboxName: "", templates: {} } });
      log("connected WhatsApp (Arkesel KOVA IQ)");
      break;
    }
    case "whatsapp-options": {
      const [a, b] = await Promise.all([whatsappInboxes(), whatsappTemplates()]);
      if ("error" in a) return fail(a.error, 502);
      return "error" in b ? fail(b.error, 502) : NextResponse.json({ ...a, ...b });
    }
    case "whatsapp-save": {
      const r = await saveWhatsApp(body);
      if ("error" in r) return fail(r.error);
      log(`saved WhatsApp messages (${whatsappSettings().on ? "on" : "off"})`);
      break;
    }
    case "whatsapp-test": {
      const to = text("to", 20), use = text("use", 20);
      if (to.replace(/\D/g, "").length < 9) return fail("Enter your phone number.");
      if (!Object.hasOwn(WHATSAPP_USES, use)) return fail("Choose which message to test.");
      if (limited(`whatsapp-test|${guard.sub}`, 5, 60_000)) return fail("Wait a minute before testing again.", 429);
      const r = await withTenant(me.tenantId, () => sendWhatsApp(use as WhatsAppUse, to, { link: "https://example.com/test", name: "Ama", business: "Test WiFi", code: "TEST-1234", package: "1 day", from: "Test WiFi", ref: "TEST" }));
      return r.ok ? NextResponse.json({ ok: true }) : fail(r.detail, 502);
    }
    case "whatsapp-remove":
      removeKey("whatsapp");
      setPlatformSettings({ whatsapp: undefined });
      log("disconnected WhatsApp");
      break;
    default:
      return fail("Unknown action.");
  }
  return NextResponse.json(view());
}
