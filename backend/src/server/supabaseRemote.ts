// Optional copy of the whole database in Supabase.
// Render's disk is wiped on every deploy, so when these two settings are present
// the file on disk is only a cache and Supabase is the copy that survives.

import crypto from "node:crypto";

type Pull =
  | { ok: true; body: unknown | null }
  | { ok: false };

function projectUrl() {
  return (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
}

function serviceKey() {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || "";
}

export function supabaseEnabled() {
  return projectUrl().startsWith("https://") && serviceKey().length > 20;
}

function headers(extra?: Record<string, string>) {
  return {
    apikey: serviceKey(),
    Authorization: `Bearer ${serviceKey()}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

/** Read the saved database. ok:false means Supabase could not be read, so the caller must not overwrite it. */
export async function pullDatabase(): Promise<Pull> {
  if (!supabaseEnabled()) return { ok: true, body: null };
  try {
    const response = await fetch(`${projectUrl()}/rest/v1/hotspotpro_db?id=eq.main&select=body`, { headers: headers(), signal: AbortSignal.timeout(20_000) });
    if (!response.ok) {
      console.error("[hotspotpro] could not read Supabase:", response.status, await response.text());
      return { ok: false };
    }
    const rows = (await response.json()) as { body?: unknown }[];
    return { ok: true, body: rows[0]?.body ?? null };
  } catch (error) {
    console.error("[hotspotpro] could not read Supabase:", error);
    return { ok: false };
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Read the saved database at start-up, waiting for as long as it takes. Starting without it would show
 * every business as gone, and the next save would write that empty copy over the real one.
 */
export async function pullDatabaseWhenReady(waitMs = 2000): Promise<unknown | null> {
  for (let wait = waitMs; ; wait = Math.min(wait * 2, 15_000)) {
    const remote = await pullDatabase();
    if (remote.ok) return remote.body;
    console.error(`[hotspotpro] the saved data cannot be read yet; trying again in ${Math.round(wait / 1000)}s (not starting without it)`);
    await sleep(wait);
  }
}

async function sendDatabase(body: unknown): Promise<boolean> {
  try {
    const response = await fetch(`${projectUrl()}/rest/v1/hotspotpro_db`, {
      method: "POST",
      headers: headers({ Prefer: "resolution=merge-duplicates" }),
      body: JSON.stringify({ id: "main", body, updated_at: new Date().toISOString() }),
      signal: AbortSignal.timeout(20_000),
    });
    if (response.ok) return true;
    console.error("[hotspotpro] could not save to Supabase:", response.status, await response.text());
  } catch (error) {
    console.error("[hotspotpro] could not save to Supabase:", error);
  }
  return false;
}

let waiting: { body: unknown } | null = null;
let saving: Promise<void> | null = null;

async function saveLoop(retryMs: number) {
  let wait = retryMs;
  while (waiting) {
    const job: { body: unknown } = waiting;
    waiting = null;
    if (await sendDatabase(job.body)) wait = retryMs;
    else {
      waiting ??= job;
      await sleep(wait);
      wait = Math.min(wait * 2, 30_000);
    }
  }
  saving = null;
}

/**
 * Save the whole database. One save at a time, so an older copy can never land after a newer one, and a
 * save that fails is tried again. Missing settings means "not hosted", and that is not an error.
 */
export function pushDatabase(body: unknown, retryMs = 2000): Promise<void> {
  if (!supabaseEnabled()) return Promise.resolve();
  waiting = { body };
  saving ??= saveLoop(retryMs);
  return saving;
}

// --- Rows of the split copy (see splitStore.ts) ---

const TABLE = () => `${projectUrl()}/rest/v1/hotspotpro_db`;

/** When the newest of these rows was saved (ms), or null when there is none. Throws when it cannot be read. */
export async function stampOf(filter: string): Promise<number | null> {
  const response = await fetch(`${TABLE()}?${filter}&select=updated_at&order=updated_at.desc&limit=1`, { headers: headers(), signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Supabase answered ${response.status}`);
  const rows = (await response.json()) as { updated_at: string }[];
  return rows[0] ? Date.parse(rows[0].updated_at) : null;
}

/** All rows that match, in pages. Throws when any page cannot be read: half the data must never be used. */
export async function loadRows(filter: string, page = 200, columns = "id,body"): Promise<{ id: string; body: unknown }[]> {
  const out: { id: string; body: unknown }[] = [];
  for (let last = ""; ; ) {
    const after = last ? `&and=(id.gt.${encodeURIComponent(`"${last}"`)})` : "";
    const response = await fetch(`${TABLE()}?${filter}${after}&select=${columns}&order=id.asc&limit=${page}`, { headers: headers(), signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`Supabase answered ${response.status}`);
    const rows = (await response.json()) as { id: string; body: unknown }[];
    out.push(...rows);
    if (rows.length < page) return out;
    last = rows[rows.length - 1].id;
  }
}

/** Save rows in one go (all or none). `text` is the body, already JSON. */
export async function saveRows(rows: { id: string; text: string }[]): Promise<boolean> {
  try {
    const at = JSON.stringify(new Date().toISOString());
    const response = await fetch(TABLE(), {
      method: "POST",
      headers: headers({ Prefer: "resolution=merge-duplicates,return=minimal" }),
      body: `[${rows.map((r) => `{"id":${JSON.stringify(r.id)},"body":${r.text},"updated_at":${at}}`).join(",")}]`,
      signal: AbortSignal.timeout(30_000),
    });
    if (response.ok) return true;
    console.error("[hotspotpro] could not save to Supabase:", response.status, await response.text());
  } catch (error) {
    console.error("[hotspotpro] could not save to Supabase:", error);
  }
  return false;
}

export async function removeRows(filter: string): Promise<boolean> {
  if (!filter.startsWith("id=like.t%7C")) return false; // only rows of one business
  const response = await fetch(`${TABLE()}?${filter}`, { method: "DELETE", headers: headers(), signal: AbortSignal.timeout(20_000) }).catch(() => null);
  return !!response?.ok;
}

/** How many days of safety copies are kept beside the live data. */
const BACKUP_DAYS = 14;

/** One safety copy a day in Supabase (the server's own disk is wiped at every deploy). The day's first copy is kept. */
export async function backupDatabase(body: unknown): Promise<boolean> {
  if (!supabaseEnabled()) return false;
  try {
    const now = new Date();
    const response = await fetch(`${projectUrl()}/rest/v1/hotspotpro_db`, {
      method: "POST",
      headers: headers({ Prefer: "resolution=ignore-duplicates" }),
      body: JSON.stringify({ id: `backup-${now.toISOString().slice(0, 10)}`, body, updated_at: now.toISOString() }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      console.error("[hotspotpro] could not save the daily safety copy:", response.status, await response.text());
      return false;
    }
    const oldest = `backup-${new Date(now.getTime() - BACKUP_DAYS * 86_400_000).toISOString().slice(0, 10)}`;
    await fetch(`${projectUrl()}/rest/v1/hotspotpro_db?and=(id.like.backup-*,id.lt.${oldest})`, { method: "DELETE", headers: headers(), signal: AbortSignal.timeout(20_000) });
    return true;
  } catch (error) {
    console.error("[hotspotpro] could not save the daily safety copy:", error);
    return false;
  }
}

/** The file store. When it is slow, the page gets an answer instead of waiting for ever. */
const stored = (url: string, init: RequestInit = {}) => fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });

// --- Files (chat pictures, voice notes, short videos) in Supabase Storage ---
// Kept out of the database document so it stays small. The bucket is private: files are only
// read back through the server, which checks who is asking.

const BUCKET = "chat-files";
let bucketReady = false;

async function ensureBucket() {
  if (bucketReady) return;
  const response = await stored(`${projectUrl()}/storage/v1/bucket`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }),
  });
  // 200: made now. 400/409: it was already there.
  if (response.ok || response.status === 400 || response.status === 409) bucketReady = true;
  else console.error("[hotspotpro] could not make the chat file store:", response.status, await response.text());
}

export async function putFile(key: string, bytes: Buffer, type: string): Promise<boolean> {
  if (!supabaseEnabled()) return false;
  await ensureBucket().catch(() => undefined);
  const response = await stored(`${projectUrl()}/storage/v1/object/${BUCKET}/${key}`, {
    method: "POST",
    headers: { apikey: serviceKey(), Authorization: `Bearer ${serviceKey()}`, "Content-Type": type, "x-upsert": "true" },
    body: new Uint8Array(bytes),
  }).catch(() => null);
  if (!response?.ok) console.error("[hotspotpro] could not save a chat file:", response?.status ?? "no answer", (await response?.text().catch(() => "")) ?? "");
  return !!response?.ok;
}

export async function getFile(key: string): Promise<{ bytes: Buffer; type: string } | null> {
  if (!supabaseEnabled()) return null;
  const response = await stored(`${projectUrl()}/storage/v1/object/${BUCKET}/${key}`, { headers: { apikey: serviceKey(), Authorization: `Bearer ${serviceKey()}` } }).catch(() => null);
  if (!response?.ok) return null;
  const bytes = await response.arrayBuffer().catch(() => null);
  return bytes && { bytes: Buffer.from(bytes), type: response.headers.get("content-type") ?? "application/octet-stream" };
}

// --- Videos of a site, from the Hotspot Plan page ---
// Phone videos are bigger than the website lets through, so the phone sends them straight to
// Supabase Storage with a one-time upload link; only the super admin can watch them (a short-lived link).

const VIDEO_BUCKET = "plan-videos";
export const MAX_PLAN_VIDEO = 50 * 1024 * 1024;
export const PLAN_VIDEO_PATH = /^\d{6}\/[a-f0-9]{24}\.(mp4|mov|webm|3gp|m4v)$/;
let videoBucketReady = false;

async function ensureVideoBucket() {
  if (videoBucketReady) return true;
  const response = await stored(`${projectUrl()}/storage/v1/bucket`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ id: VIDEO_BUCKET, name: VIDEO_BUCKET, public: false, file_size_limit: MAX_PLAN_VIDEO, allowed_mime_types: ["video/*"] }),
  }).catch(() => null);
  if (response && (response.ok || response.status === 400 || response.status === 409)) videoBucketReady = true;
  else console.error("[hotspotpro] could not make the plan video store:", response?.status);
  return videoBucketReady;
}

/** A one-time link the visitor's phone uploads one video to (PUT the file). */
export async function signPlanVideoUpload(ext: string): Promise<{ path: string; uploadUrl: string } | null> {
  if (!supabaseEnabled() || !(await ensureVideoBucket())) return null;
  const month = new Date().toISOString().slice(0, 7).replace("-", "");
  const path = `${month}/${crypto.randomBytes(12).toString("hex")}.${ext}`;
  const response = await stored(`${projectUrl()}/storage/v1/object/upload/sign/${VIDEO_BUCKET}/${path}`, { method: "POST", headers: headers() }).catch(() => null);
  if (!response?.ok) return null;
  const body = (await response.json().catch(() => ({}))) as { url?: string };
  return body.url ? { path, uploadUrl: `${projectUrl()}/storage/v1${body.url}` } : null;
}

// --- Short videos on announcements (Super admin → Announcements), shown on the website and login pages ---

const GREETING_BUCKET = "greeting-videos";
export const MAX_GREETING_VIDEO = 20 * 1024 * 1024;
export const GREETING_VIDEO_PATH = /^\d{6}\/[a-f0-9]{24}\.(mp4|mov|webm|m4v)$/;
let greetingBucketReady = false;

/** A one-time link the super admin's browser uploads one video to (PUT the file). */
export async function signGreetingVideoUpload(ext: string): Promise<{ path: string; uploadUrl: string } | null> {
  if (!supabaseEnabled()) return null;
  if (!greetingBucketReady) {
    const made = await stored(`${projectUrl()}/storage/v1/bucket`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ id: GREETING_BUCKET, name: GREETING_BUCKET, public: false, file_size_limit: MAX_GREETING_VIDEO, allowed_mime_types: ["video/*"] }),
    }).catch(() => null);
    // 400/409: it was already there.
    if (!made || !(made.ok || made.status === 400 || made.status === 409)) {
      console.error("[hotspotpro] could not make the announcement video store:", made?.status);
      return null;
    }
    greetingBucketReady = true;
  }
  const path = `${new Date().toISOString().slice(0, 7).replace("-", "")}/${crypto.randomBytes(12).toString("hex")}.${ext}`;
  const response = await stored(`${projectUrl()}/storage/v1/object/upload/sign/${GREETING_BUCKET}/${path}`, { method: "POST", headers: headers() }).catch(() => null);
  if (!response?.ok) return null;
  const body = (await response.json().catch(() => ({}))) as { url?: string };
  return body.url ? { path, uploadUrl: `${projectUrl()}/storage/v1${body.url}` } : null;
}

// The same video opens on every phone of a hotspot at once: it is fetched once and kept for a while, never
// more than KEEP_VIDEOS together (the server's memory is small).
const KEEP_VIDEOS = 24 * 1024 * 1024;
const videos = new Map<string, Buffer>();
const fetching = new Map<string, Promise<Buffer | null>>();

/** The video itself, or null. */
export async function greetingVideo(path: string): Promise<Buffer | null> {
  if (!supabaseEnabled() || !GREETING_VIDEO_PATH.test(path)) return null;
  const kept = videos.get(path);
  if (kept) return kept;
  const busy = fetching.get(path);
  if (busy) return busy;
  const job = (async () => {
    const response = await stored(`${projectUrl()}/storage/v1/object/${GREETING_BUCKET}/${path}`, {
      headers: { apikey: serviceKey(), Authorization: `Bearer ${serviceKey()}` },
    }).catch(() => null);
    const bytes = response?.ok ? await response.arrayBuffer().catch(() => null) : null;
    if (!bytes) return null;
    const video = Buffer.from(bytes);
    let total = video.length;
    for (const v of videos.values()) total += v.length;
    for (const [k, v] of videos) { if (total <= KEEP_VIDEOS) break; videos.delete(k); total -= v.length; }
    videos.set(path, video);
    return video;
  })().finally(() => fetching.delete(path));
  fetching.set(path, job);
  return job;
}

/** A link to watch a video for an hour (super admin). */
export async function planVideoLink(path: string): Promise<string | null> {
  if (!supabaseEnabled() || !PLAN_VIDEO_PATH.test(path)) return null;
  const response = await stored(`${projectUrl()}/storage/v1/object/sign/${VIDEO_BUCKET}/${path}`, {
    method: "POST", headers: headers(), body: JSON.stringify({ expiresIn: 3600 }),
  }).catch(() => null);
  if (!response?.ok) return null;
  const body = (await response.json().catch(() => ({}))) as { signedURL?: string };
  return body.signedURL ? `${projectUrl()}/storage/v1${body.signedURL}` : null;
}
