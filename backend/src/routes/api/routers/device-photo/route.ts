import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { type Session, sessionFromRequest } from "@/server/auth";
import { featureOn } from "@/server/features";
import { limited } from "@/server/limit";
import { mapOf, mappable, routerList } from "@/server/networkMap";
import { normMac } from "@/server/networkMapTree";
import { staffConfigures, staffOf } from "@/server/staff";
import { currentTenantId, getState, setState } from "@/server/store";

// The owner's own photos of access points, by MAC. Kept apart from the lists that every screen reloads.
//   GET            -> { photos: { MAC: version } }
//   GET ?mac=&v=   -> the picture (a new photo gets a new version, so the browser may keep it)
//   POST {mac, image}  image: a small JPEG as a data URL, or null to go back to the standard picture
const JPEG = /^data:image\/jpeg;base64,(\/9j\/[A-Za-z0-9+/]+=*)$/; // "/9j/" = the first bytes of every JPEG
const MAX_CHARS = 60_000;
const MAX_PHOTOS = 200;

const saved = (): Record<string, string> => {
  const v = getState("devicePhotos")?.value;
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, string>) : {};
};
const version = (image: string) => createHash("sha256").update(image).digest("hex").slice(0, 10);
const photosOn = (session: Session) => featureOn("found-aps", currentTenantId(), session);
const no = (message: string, status: number) => NextResponse.json({ message }, { status });

export async function GET(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return no("Admin only.", 401);
  const asked = new URL(request.url).searchParams.get("mac");
  const photos = photosOn(session) ? saved() : {};
  if (asked === null) {
    return NextResponse.json({ photos: Object.fromEntries(Object.entries(photos).map(([mac, image]) => [mac, version(image)])) }, { headers: { "Cache-Control": "no-store" } });
  }
  const mac = normMac(asked);
  const data = mac && Object.hasOwn(photos, mac) ? JPEG.exec(photos[mac])?.[1] : undefined;
  if (!data) return no("No photo.", 404);
  return new Response(Buffer.from(data, "base64"), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=2592000" } });
}

export async function POST(request: Request) {
  const session = sessionFromRequest(request);
  if (!session || session.role !== "admin") return no("Admin only.", 401);
  const staff = session.st ? staffOf(session) : null;
  if (session.ro || (session.st && (!staff || !staffConfigures(staff)))) return no("Your role cannot change this.", 403);
  if (!photosOn(session)) return no("This is not available yet.", 403);
  if (limited(`devicephoto|${session.sub}`, 30, 60_000)) return no("Too many photos. Wait a minute.", 429);
  const body = (await request.json().catch(() => ({}))) as { mac?: unknown; image?: unknown };
  const mac = normMac(body.mac);
  if (!mac) return no("That access point has no MAC address.", 400);
  const photos = { ...saved() };
  if (body.image === null) delete photos[mac];
  else {
    if (typeof body.image !== "string" || body.image.length > MAX_CHARS || !JPEG.test(body.image)) return no("That picture could not be used. Try another one.", 400);
    const list = getState("accessPoints")?.value;
    const added = Array.isArray(list) && (list as { macAddress?: unknown }[]).some((a) => normMac(a?.macAddress) === mac);
    if (!added && !routerList().some((r) => mappable(r) && mapOf(r).devices.some((d) => d.mac === mac))) return no("That access point is not on your network.", 404);
    if (!Object.hasOwn(photos, mac) && Object.keys(photos).length >= MAX_PHOTOS) return no(`You can keep ${MAX_PHOTOS} photos. Remove one first.`, 400);
    photos[mac] = body.image;
  }
  setState("devicePhotos", photos, `admin:${session.sub}`);
  return NextResponse.json({ ok: true });
}
