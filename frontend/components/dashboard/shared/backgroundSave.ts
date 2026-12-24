"use client";

// Saves that never hold the page. The screen shows the new value at once and the owner can leave; the
// save finishes in the background, and the caller shows a message if it did not work.

type Reply = { ok: boolean; status: number; data: Record<string, unknown> };

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** One request that also finishes when the tab is closed, tried once more when the network dropped. */
async function send(url: string, method: "PUT" | "POST", body: unknown): Promise<Reply> {
  const text = JSON.stringify(body);
  // Browsers only allow small requests to outlive the page.
  const init: RequestInit = { method, headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: text, keepalive: text.length < 50_000 };
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(url, init).catch(() => null);
    if (response && (response.status < 502 || attempt > 0)) {
      return { ok: response.ok, status: response.status, data: ((await response.json().catch(() => null)) ?? {}) as Record<string, unknown> };
    }
    if (attempt > 0) return { ok: false, status: 0, data: { message: "Could not reach the server. Check your internet." } };
    await wait(1500);
  }
}

const lines = new Map<string, Promise<unknown>>();

/** Saves with the same name go one after the other, so an older one never lands on top of a newer one. */
export function sendInOrder(name: string, url: string, method: "PUT" | "POST", body: unknown): Promise<Reply> {
  const run = (lines.get(name) ?? Promise.resolve()).then(() => send(url, method, body));
  lines.set(name, run);
  return run;
}

/** Save one setting. False: it did not reach the server. */
export async function saveSetting(name: string, value: unknown): Promise<boolean> {
  return (await sendInOrder(name, `/api/state/${name}`, "PUT", { value })).ok;
}

/** Save only one entry of a setting that is kept per router or site. */
export async function saveSettingEntry(name: string, key: string, value: unknown): Promise<boolean> {
  const first = await sendInOrder(name, `/api/state/${name}`, "PUT", { patch: { keys: { [key]: value } } });
  // 422: nothing is saved under this name yet.
  return first.status === 422 ? saveSetting(name, { [key]: value }) : first.ok;
}

export type RouterSave = { ok: boolean; message: string; live: boolean; jobId: string | null; status: number };

/** Hand a change to the server for one router. The server keeps it until the router collects it. */
export async function saveToRouter(ip: string, body: Record<string, unknown>): Promise<RouterSave> {
  const r = await sendInOrder(`router:${ip}`, "/api/routers/jobs", "POST", { ip, ...body });
  const job = r.data.job as { id?: string; status?: string; output?: string } | undefined;
  const ok = r.ok && !!job?.id && job.status !== "failed";
  return { ok, status: r.status, message: String(r.data.message ?? job?.output ?? "Could not save. Try again."), live: r.data.live !== false, jobId: ok ? job!.id! : null };
}

/** What to say once the server has the change. */
export function savedText(what: string, routerName: string, live: boolean) {
  return live ? `${what} saved. The router applies it in a few seconds.` : `${what} saved. ${routerName} is off now and gets it when it is back on.`;
}
