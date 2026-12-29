import { NextResponse } from "next/server";
import { sessionFromRequest } from "@/server/auth";
import { onDefaultLogin } from "@/server/defaultLogin";
import { DEFAULT_LOGIN_MESSAGE } from "@/server/installerAccess";
import { limited } from "@/server/limit";
import { askMoneyCode, moneyLocked, moneyOwner, tryMoneyCode, waitingMoneyCode } from "@/server/moneyCode";

// Settings -> Payments of a business that was handed over: the owner confirms with a code sent to their phone.
//   GET -> { locked, phone (its last digits), waiting, sent }   POST -> sends the code   PUT { code } -> confirms
// The code itself is never in an answer.
function ownerOf(request: Request) {
  const s = sessionFromRequest(request);
  if (!s?.tid || s.role !== "admin" || s.st || s.via || s.sup) return NextResponse.json({ message: "Only the business owner can do this." }, { status: 403 });
  if (onDefaultLogin(s)) return NextResponse.json({ message: DEFAULT_LOGIN_MESSAGE }, { status: 403 });
  return s.tid;
}
function answer(tenantId: string) {
  const owner = moneyOwner(tenantId), wait = owner && waitingMoneyCode(owner);
  return NextResponse.json({ locked: moneyLocked(tenantId), phone: owner?.phone ? owner.phone.slice(-4) : "", waiting: !!wait, sent: wait?.sent === true }, { headers: { "Cache-Control": "no-store" } });
}
export async function GET(request: Request) {
  const id = ownerOf(request);
  return typeof id === "string" ? answer(id) : id;
}
export async function POST(request: Request) {
  const id = ownerOf(request);
  if (typeof id !== "string") return id;
  if (!moneyLocked(id)) return answer(id);
  if (limited(`money-code|${id}`, 5, 24 * 3600_000)) return NextResponse.json({ message: "You asked for the code many times. Try again tomorrow, or contact HotspotPro." }, { status: 429 });
  await askMoneyCode(id);
  return answer(id);
}
export async function PUT(request: Request) {
  const id = ownerOf(request);
  if (typeof id !== "string") return id;
  if (!moneyLocked(id)) return answer(id);
  const body = (await request.json().catch(() => ({}))) as { code?: unknown };
  const problem = tryMoneyCode(id, String(body.code ?? "").slice(0, 20));
  return problem ? NextResponse.json({ message: problem }, { status: 400 }) : answer(id);
}
