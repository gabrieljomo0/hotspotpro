import { NextResponse } from "next/server";
import { changeHolidays, holidaysIn, holidaySettings } from "@/server/holidays";
import { REGIONS } from "@/server/region";
import { addAudit } from "@/server/store";
import { isDenied, requireSuper } from "@/server/superGuard";

// Super admin → Greetings & notices → Holiday calendar. GET ?year=2027: the settings and every day of that year
// (for this year also the next one, so the coming days do not stop at December).
// POST: one change (see changeHolidays).
export async function GET(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const now = new Date().getUTCFullYear();
  const asked = Number(new URL(request.url).searchParams.get("year"));
  const year = asked >= now && asked <= now + 5 ? asked : now;
  const { days: _d, own, ...settings } = holidaySettings();
  void _d;
  return NextResponse.json({ year, settings, own: own ?? [], days: [...holidaysIn(year), ...(year === now ? holidaysIn(year + 1) : [])], countries: REGIONS.map((r) => r.country) }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const guard = requireSuper(request);
  if (isDenied(guard)) return guard;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const wrong = changeHolidays(body);
  if (wrong) return NextResponse.json({ message: wrong }, { status: 400 });
  addAudit({ type: "announcement", text: `Holiday calendar: ${String(body.action)}${body.id || body.name ? ` ${String(body.name ?? body.id).slice(0, 60)}` : ""}`, actor: guard.email });
  return NextResponse.json({ ok: true });
}
