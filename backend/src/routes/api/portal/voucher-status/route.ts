import { NextResponse } from "next/server";
import { atLimit, clientIp, crowdLimited, limited } from "@/server/limit";
import {
  findPackageByName,
  findVoucher,
  voucherBytes,
  voucherSeconds,
  voucherAllowedOnRouter,
  voucherCountFrom,
  voucherLimitBy,
  voucherUsesCalendar,
} from "@/server/packages";
import { usedBytes, usedSeconds } from "@/server/radius";
import { findRouterByToken } from "@/server/provision";
import { moveCodeFor } from "@/server/voucherMove";

// Public, read only: what a voucher gives and how much is left, for the "You're connected" page
// customers see after logging in. It never changes the voucher or the router. The voucher code is the
// proof (as at login); the password and anything about the business stay out of the answer.
//   POST { username }  header x-hsp-rt: <router token>
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { username?: string; mac?: string };
  const wrong = `vst-wrong|${clientIp(request)}`;
  if (atLimit(wrong, 60, 60_000) || crowdLimited("vst", request, body.username, 30, 1200)) {
    return NextResponse.json({ ok: false, message: "Too many checks. Wait a minute." }, { status: 429 });
  }
  const token = (request.headers.get("x-hsp-rt") || "").trim();
  const router = token ? findRouterByToken(token) : null;
  const code = String(body.username ?? "").trim().slice(0, 64);
  const v = code ? findVoucher(code) : null;
  if (!router || !v || !voucherAllowedOnRouter(v.batchId, v.packageName, router.ip)) {
    limited(wrong, 60, 60_000);
    return NextResponse.json({ ok: false, message: "We could not find this voucher on this WiFi." }, { status: 404 });
  }
  const pkg = findPackageByName(v.packageName);
  if (!pkg) return NextResponse.json({ ok: false, message: "This voucher's package was removed." }, { status: 404 });

  const now = Date.now();
  const limitBy = voucherLimitBy(v);
  const countFrom = voucherCountFrom(v);
  const calendar = voucherUsesCalendar(v);
  const durationSeconds = voucherSeconds(v, pkg);
  const dataCapBytes = limitBy === "days" ? null : voucherBytes(v, pkg);
  const bytesUsed = Math.round(Math.max(usedBytes(v.code), v.bytesUsed ?? 0));
  const bytesLeft = dataCapBytes === null ? null : Math.max(0, dataCapBytes - bytesUsed);

  // Time: a calendar voucher ends at a fixed moment; a "while online" voucher spends its time only
  // while connected; a data-only voucher has no clock.
  let secondsLeft: number | null = null;
  let endsAtMs: number | null = null;
  if (limitBy !== "data") {
    if (calendar) {
      endsAtMs = v.expiresAtMs ?? (v.activatedAtMs ? v.activatedAtMs + durationSeconds * 1000 : now + durationSeconds * 1000);
      secondsLeft = Math.max(0, Math.floor((endsAtMs - now) / 1000));
    } else {
      secondsLeft = Math.max(0, durationSeconds - usedSeconds(v));
    }
  }

  const finished =
    v.status === "Expired" || (secondsLeft !== null && secondsLeft <= 0 && !!v.activatedAtMs) || (bytesLeft !== null && bytesLeft <= 0);

  return NextResponse.json(
    {
      ok: true,
      code: v.code,
      packageName: pkg.name,
      speedDownMbps: pkg.downloadMbps || null,
      speedUpMbps: pkg.uploadMbps || null,
      devices: v.devices ?? pkg.devices ?? 1,
      limitBy,
      countFrom,
      durationSeconds: limitBy === "data" ? null : durationSeconds,
      dataCapBytes,
      bytesUsed,
      bytesLeft,
      secondsLeft,
      endsAtMs,
      activatedAtMs: v.activatedAtMs ?? null,
      finished,
      // Only for the phone that has the voucher: its address is the proof.
      moveCode: v.boundMac && !finished ? moveCodeFor(v, String(body.mac ?? "").slice(0, 40)) : null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
