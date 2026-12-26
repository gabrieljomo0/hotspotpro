import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { autoSettings, customers, fill, greetingsAllowed, mayGreet, onlineBuyers, portalWish, sends, setAuto, setPortalWish, setStopped, startSend, wishesOn } from "@/server/greetings";
import { comingHolidays, localDay } from "@/server/holidays";
import { pricing } from "@/server/pricing";
import { region } from "@/server/region";
import { smsReady } from "@/server/sms";

// The owner's "Wish customers" page.
//   GET: the coming holidays, the customers whose numbers the business has, and what was sent.
//   POST { action: "send", kind: "greeting" | "promo", text, keys: [...], online?: true, holiday? }
//        { action: "auto", id, on } | { action: "stop", key, on }
//        { action: "portal", on, title, message, sticker, effect, until }: the wish on the own login page
// Looking is free; sending and showing need the premium feature "wishes".
const no = (message: string, status: number) => NextResponse.json({ message }, { status });

function guard(request: Request) {
  if (!mayGreet(sessionFromRequest(request))) return no("Only the business owner can do this.", 403);
  if (!greetingsAllowed()) return no("Texting customers is switched off by the platform.", 403);
  return null;
}
const coming = () => {
  const { country, timezone } = region();
  return comingHolidays(country, localDay(Date.now(), timezone), 366);
};

export async function GET(request: Request) {
  const stop = guard(request);
  if (stop) return stop;
  const own = customers();
  const known = new Set(own.map((c) => c.key));
  const auto = new Set(autoSettings().on);
  const seen = new Set<string>();
  return NextResponse.json({
    premium: wishesOn(),
    dialCode: region().dialCode,
    price: pricing().extras.wishes, currency: pricing().currency,
    portal: portalWish(),
    smsReady: smsReady(),
    country: region().country,
    // Each day once: the next time it comes.
    holidays: coming().filter((h) => !seen.has(h.id) && seen.add(h.id)).map((h) => ({ id: h.id, name: h.name, date: h.date, from: h.from, until: h.until, moon: h.moon, sticker: h.sticker, effect: h.effect, title: h.title, message: h.message, sms: fill(h.sms), auto: auto.has(h.id) })),
    customers: own,
    online: onlineBuyers(own, false).length,
    onlineOffers: onlineBuyers(own).length,
    // Who got it is told for the customers above only, never for hidden numbers.
    sends: sends().map((s) => ({ ...s, detail: s.detail?.replace(/\d{6,}/g, "…"), keys: s.holiday ? s.keys?.filter((k) => known.has(k)) : undefined })),
  }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const refuse = guard(request);
  if (refuse) return refuse;
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const paid = wishesOn();
  if (!paid && (b.action === "send" || (b.action !== "stop" && b.on === true))) return no("Customer wishes is a premium feature. Buy it under Payment first.", 402);
  if (b.action === "portal") {
    const problem = setPortalWish(b);
    return problem ? no(problem, 400) : NextResponse.json({ ok: true });
  }
  if (b.action === "auto") {
    const h = coming().find((x) => x.id === b.id);
    if (!h) return no("That day is not in the calendar.", 404);
    if (b.on === true && !smsReady()) return no("Connect your SMS account first, in Settings, SMS.", 409);
    setAuto(h.id, b.on === true);
    return NextResponse.json({ ok: true });
  }
  if (b.action === "stop") {
    const key = String(b.key ?? "");
    if (!customers().some((c) => c.key === key)) return no("That customer is no longer in the list.", 404);
    setStopped(key, b.on === true);
    return NextResponse.json({ ok: true });
  }
  if (b.action !== "send") return no("Unknown action.", 400);
  const text = String(b.text ?? "").trim();
  if (!text) return no("Write the message.", 400);
  if (text.length > 480) return no("The message is too long. Keep it under 480 characters.", 400);
  if (!smsReady()) return no("Connect your SMS account first, in Settings, SMS.", 409);
  const own = customers();
  const keys = new Set((Array.isArray(b.keys) ? b.keys : []).map(String));
  const h = b.kind === "promo" ? undefined : coming().find((x) => x.id === b.holiday);
  const started = startSend(
    [
      ...own.filter((c) => keys.has(c.key)),
      ...(b.online === true ? onlineBuyers(own, !h).map((p) => ({ ...p, hidden: true })) : []),
    ],
    text,
    { kind: b.kind === "promo" ? "promo" : "greeting", ...(h ? { holiday: `${h.id}-${h.date.slice(0, 4)}` } : {}) },
  );
  if ("error" in started) return no(started.error, 409);
  return NextResponse.json({ total: started.send.total });
}
