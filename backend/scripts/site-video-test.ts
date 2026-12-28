// One announcement video, opened by many phones at once: fetched once, sent in parts.  npx tsx scripts/site-video-test.ts
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
process.env.HOTSPOTPRO_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hsp-video-"));
process.env.SUPABASE_URL = "https://files.example.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "only-for-this-test-0123456789";
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, more: unknown = "") => { ok ? (passed += 1) : (failed += 1); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || more === "" ? "" : `  (${JSON.stringify(more).slice(0, 300)})`}`); };
const SIZE = 3_500_000, video = Buffer.alloc(SIZE, "hotspot video ");
let fetched = 0;
const real = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url.startsWith("http://127.0.0.1")) return real(input, init);
  if (url.includes("/storage/v1/object/")) { fetched += 1; await new Promise((r) => setTimeout(r, 100)); return new Response(new Uint8Array(video)); }
  return new Response("[]");
}) as typeof fetch;

(async () => {
  const { setPlatformSettings } = await import("../src/server/store");
  const { handleHttp } = await import("../src/http/adapter");
  setPlatformSettings({ announcements: [{ id: "v1", title: "Hi", video: "202612/0123456789abcdef01234567.mp4", updatedAt: new Date().toISOString() }] } as never);
  const server = http.createServer((q, s) => void handleHttp(q, s));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/site-video?announcement=v1`;
  const get = async (range?: string) => { const r = await fetch(url, { headers: range ? { range } : {} }); return { status: r.status, h: r.headers, b: Buffer.from(await r.arrayBuffer()) }; };
  const all = await Promise.all(Array.from({ length: 20 }, () => get()));
  check("twenty phones get the whole video", all.every((r) => r.status === 200 && r.b.equals(video)), all.map((r) => [r.status, r.b.length]));
  check("it was fetched once", fetched === 1, fetched);
  const a = await get("bytes=0-1"), rest = await get("bytes=100-"), tail = await get("bytes=-10"), off = await get(`bytes=${SIZE}-`);
  check("an iPhone's first question (two bytes) is answered", a.status === 206 && a.b.length === 2 && a.h.get("content-range") === `bytes 0-1/${SIZE}`, a.h.get("content-range"));
  check("a long part comes at most 1 MB at a time", rest.status === 206 && rest.b.length === 1024 * 1024 && rest.b.equals(video.subarray(100, 100 + 1024 * 1024)), rest.b.length);
  check("the end, and past the end", tail.b.equals(video.subarray(SIZE - 10)) && off.status === 416, [tail.b.length, off.status]);
  const stop = new AbortController();
  const half = await fetch(url, { signal: stop.signal });
  await half.body!.getReader().read(); stop.abort();
  check("a phone that closes the page half way harms nothing", (await get("bytes=0-1")).status === 206);
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
