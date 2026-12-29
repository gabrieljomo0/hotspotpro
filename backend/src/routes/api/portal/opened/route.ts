import { crowdLimited } from "@/server/limit";
import { list, normalizeMac, type Vch } from "@/server/packages";
import { findRouterByToken } from "@/server/provision";
import { noteOpened } from "@/server/wifiSignal";

// Public: the login page opened on a phone. Kept with the last voucher of that phone, so its details can say whether
// the login page came back by itself after the voucher finished.
//   POST { mac }   (header x-hsp-rt: <router token>)
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { mac?: unknown };
  const mac = normalizeMac(typeof body.mac === "string" ? body.mac : "");
  if (!mac || crowdLimited("opened", request, mac, 6, 1200)) return new Response(null, { status: 204 });
  if (!findRouterByToken((request.headers.get("x-hsp-rt") || "").trim())) return new Response(null, { status: 204 });
  const at = (v: Vch) => v.activatedAtMs ?? v.usedAtMs ?? 0;
  const last = list<Vch>("vouchers").filter((v) => v?.activatedAtMs && normalizeMac(v.boundMac) === mac).reduce<Vch | null>((a, b) => (!a || at(b) > at(a) ? b : a), null);
  if (last) noteOpened(mac, last.code, isPopUp(request.headers.get("user-agent") ?? ""));
  return new Response(null, { status: 204 });
}

/** The small window a phone opens by itself when it finds a login page, not a browser the customer opened. */
const isPopUp = (agent: string) => (/iPhone|iPad|Macintosh/.test(agent) ? /AppleWebKit/.test(agent) && !/Safari\//.test(agent) : /Android/.test(agent) && (/; wv\)/.test(agent) || /CaptivePortalLogin/i.test(agent)));
