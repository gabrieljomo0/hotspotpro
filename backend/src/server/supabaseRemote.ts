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

// --- Files (chat pictures, voice notes, short videos) in Supabase Storage ---
// Kept out of the database document so it stays small. The bucket is private: files are only
// read back through the server, which checks who is asking.

const BUCKET = "chat-files";
let bucketReady = false;

async function ensureBucket() {
  if (bucketReady) return;
  const response = await fetch(`${projectUrl()}/storage/v1/bucket`, {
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
  await ensureBucket();
  const response = await fetch(`${projectUrl()}/storage/v1/object/${BUCKET}/${key}`, {
    method: "POST",
    headers: { apikey: serviceKey(), Authorization: `Bearer ${serviceKey()}`, "Content-Type": type, "x-upsert": "true" },
    body: new Uint8Array(bytes),
  });
  if (!response.ok) console.error("[hotspotpro] could not save a chat file:", response.status, await response.text());
  return response.ok;
}

export async function getFile(key: string): Promise<{ bytes: Buffer; type: string } | null> {
  if (!supabaseEnabled()) return null;
  const response = await fetch(`${projectUrl()}/storage/v1/object/${BUCKET}/${key}`, { headers: { apikey: serviceKey(), Authorization: `Bearer ${serviceKey()}` } });
  if (!response.ok) return null;
  return { bytes: Buffer.from(await response.arrayBuffer()), type: response.headers.get("content-type") ?? "application/octet-stream" };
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
  const response = await fetch(`${projectUrl()}/storage/v1/bucket`, {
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
  const response = await fetch(`${projectUrl()}/storage/v1/object/upload/sign/${VIDEO_BUCKET}/${path}`, { method: "POST", headers: headers() }).catch(() => null);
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
    const made = await fetch(`${projectUrl()}/storage/v1/bucket`, {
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
  const response = await fetch(`${projectUrl()}/storage/v1/object/upload/sign/${GREETING_BUCKET}/${path}`, { method: "POST", headers: headers() }).catch(() => null);
  if (!response?.ok) return null;
  const body = (await response.json().catch(() => ({}))) as { url?: string };
  return body.url ? { path, uploadUrl: `${projectUrl()}/storage/v1${body.url}` } : null;
}

/** The video itself, or the part of it asked for (Range), or null. */
export async function fetchGreetingVideo(path: string, range: string | null): Promise<Response | null> {
  if (!supabaseEnabled() || !GREETING_VIDEO_PATH.test(path)) return null;
  const part = range && /^bytes=\d*-\d*$/.test(range) ? { Range: range } : undefined;
  const response = await fetch(`${projectUrl()}/storage/v1/object/${GREETING_BUCKET}/${path}`, {
    headers: { apikey: serviceKey(), Authorization: `Bearer ${serviceKey()}`, ...part },
  }).catch(() => null);
  return response?.ok ? response : null;
}

/** A link to watch a video for an hour (super admin). */
export async function planVideoLink(path: string): Promise<string | null> {
  if (!supabaseEnabled() || !PLAN_VIDEO_PATH.test(path)) return null;
  const response = await fetch(`${projectUrl()}/storage/v1/object/sign/${VIDEO_BUCKET}/${path}`, {
    method: "POST", headers: headers(), body: JSON.stringify({ expiresIn: 3600 }),
  }).catch(() => null);
  if (!response?.ok) return null;
  const body = (await response.json().catch(() => ({}))) as { signedURL?: string };
  return body.signedURL ? `${projectUrl()}/storage/v1${body.signedURL}` : null;
}
