import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { phoneKey } from "@/server/community";
import { autoSettings, customers, fill, greetingsAllowed, mayGreet, onlineBuyers, sends, setAuto, setStopped, startSend } from "@/server/greetings";
import { comingHolidays, localDay } from "@/server/holidays";
import { region } from "@/server/region";
import { smsReady } from "@/server/sms";

// The owner's "Wish customers" page.
//   GET: the coming holidays, the customers whose numbers the business has, and what was sent.
//   POST { action: "send", kind: "greeting" | "promo", text, keys: [...], numbers: [...], online?: true, holiday? }
//        { action: "auto", id, on } | { action: "stop", key, on }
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
    smsReady: smsReady(),
    country: region().country,
    // Each day once: the next time it comes.
    holidays: coming().filter((h) => !seen.has(h.id) && seen.add(h.id)).map((h) => ({ id: h.id, name: h.name, date: h.date, from: h.from, until: h.until, moon: h.moon, sticker: h.sticker, title: h.title, sms: fill(h.sms), auto: auto.has(h.id) })),
    customers: own,
    online: onlineBuyers(own).length,
    // Who got it is told for the customers above only, never for hidden numbers.
    sends: sends().map((s) => ({ ...s, detail: s.detail?.replace(/\d{6,}/g, "…"), keys: s.holiday ? s.keys?.filter((k) => known.has(k)) : undefined })),
  }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const refuse = guard(request);
  if (refuse) return refuse;
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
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
  const typed = (Array.isArray(b.numbers) ? b.numbers : []).slice(0, 500).map((n) => String(n).trim()).filter(Boolean);
  const wrong = typed.find((n) => !/^\+?[\d\s()-]+$/.test(n) || n.replace(/\D/g, "").length < 9 || n.replace(/\D/g, "").length > 15);
  if (wrong) return no(`${wrong.slice(0, 30)} is not a phone number.`, 400);
  const h = coming().find((x) => x.id === b.holiday);
  const started = startSend(
    [
      ...own.filter((c) => keys.has(c.key)),
      ...typed.map((phone) => ({ key: phoneKey(phone), phone })),
      ...(b.online === true ? onlineBuyers(own).map((p) => ({ ...p, hidden: true })) : []),
    ],
    text,
    { kind: b.kind === "promo" ? "promo" : "greeting", ...(h && b.kind !== "promo" ? { holiday: `${h.id}-${h.date.slice(0, 4)}` } : {}) },
  );
  if ("error" in started) return no(started.error, 409);
  return NextResponse.json({ total: started.send.total });
}
