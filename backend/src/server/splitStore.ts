// How the data is kept in Supabase: one small row for each part of each business, instead of one row with
// everything. A change to one voucher list rewrites that list only, so saving stays quick however many
// businesses there are. Same table (hotspotpro_db), more rows:
//
//   root                      platform settings, accounts, the list of businesses, logs
//   t|<business>|core         counters of one business
//   t|<business>|d|<part>     payments, router commands, router logs, usage…
//   t|<business>|s|<slice>    one saved list or settings (vouchers, routers, packages…)
//   main                      the WHOLE document, written when the server stops in an orderly way
//
// "main" is what older versions read and write, so going back to an older version loses nothing: whichever
// of the two is newer is the one that is loaded.

import crypto from "node:crypto";
import { loadRows, removeRows, saveRows, stampOf } from "./supabaseRemote";

type Obj = Record<string, unknown>;
export type SplitRoot = { version: 2; tenants: Record<string, unknown>; data: Record<string, Obj & { state: Obj }> } & Obj;

const SCALARS = new Set(["seq", "clearedAt", "emptiedAt"]);
const PREFIX = "t|";
export const ROOT = "root";
/** Changes that matter are on their way after this; router statistics may wait for a while (see touch). */
const SOON_MS = 250;
const LATER_MS = 20_000;
const AT_ONCE = 6;
/** One request stays below this, unless a single part is bigger. */
const MAX_BATCH = 4_000_000;

const hash = (text: string) => crypto.createHash("sha1").update(text).digest("base64");
const rowId = (tenant: string, part: string) => `${PREFIX}${tenant}|${part}`;

/** The parts one business is saved in. */
function partsOf(data: Obj & { state: Obj }): string[] {
  return ["core", ...Object.keys(data).filter((k) => k !== "state" && !SCALARS.has(k)).map((k) => `d|${k}`), ...Object.keys(data.state ?? {}).map((k) => `s|${k}`)];
}
function partValue(data: Obj & { state: Obj }, part: string): unknown {
  if (part === "core") return Object.fromEntries(Object.entries(data).filter(([k]) => SCALARS.has(k)));
  return part.startsWith("s|") ? data.state?.[part.slice(2)] : data[part.slice(2)];
}

/** Put the rows together again. Null when there is no split copy. */
export function joinRows(rows: { id: string; body: unknown }[]): SplitRoot | null {
  const root = rows.find((r) => r.id === ROOT)?.body as SplitRoot | undefined;
  if (!root) return null;
  const out = { ...root, data: {} } as SplitRoot;
  for (const { id, body } of rows) {
    if (!id.startsWith(PREFIX)) continue;
    const [, tenant, ...rest] = id.split("|");
    if (!out.tenants?.[tenant]) continue; // a business that was deleted
    const part = rest.join("|");
    const box = body as { v?: unknown; gone?: boolean } | null;
    const data = (out.data[tenant] ??= { state: {} } as Obj & { state: Obj });
    if (!box || box.gone) continue;
    if (part === "core") Object.assign(data, box.v as Obj);
    else if (part.startsWith("s|")) data.state[part.slice(2)] = box.v;
    else data[part.slice(2)] = box.v;
  }
  return out;
}

/** What to start from: the split copy, or "main" when that one is newer (or the only one). */
/** `ids`: the rows there are now, so ones that are no longer wanted can be emptied. */
export async function loadSaved(): Promise<{ body: unknown; split: boolean; ids: string[] } | null> {
  const [mainAt, rootAt, partAt] = [await stampOf("id=eq.main"), await stampOf(`id=eq.${ROOT}`), await stampOf(`id=like.${encodeURIComponent(`${PREFIX}*`)}`)];
  if (rootAt && (!mainAt || Math.max(rootAt, partAt ?? 0) > mainAt)) {
    const rows = [...(await loadRows(`id=eq.${ROOT}`)), ...(await loadRows(`id=like.${encodeURIComponent(`${PREFIX}*`)}`))];
    const joined = joinRows(rows);
    if (joined) return { body: joined, split: true, ids: rows.map((r) => r.id) };
  }
  if (!mainAt) return null;
  const body = (await loadRows("id=eq.main"))[0]?.body;
  if (!body) return null;
  const ids = partAt ? (await loadRows(`id=like.${encodeURIComponent(`${PREFIX}*`)}`, 1000, "id")).map((r) => r.id) : [];
  return { body, split: false, ids };
}

/** At start-up, waiting for as long as it takes: starting without the data would show every business as gone. */
export async function loadWhenReady(waitMs = 2000) {
  for (let wait = waitMs; ; wait = Math.min(wait * 2, 15_000)) {
    try {
      return await loadSaved();
    } catch (error) {
      console.error(`[hotspotpro] the saved data cannot be read yet; trying again in ${Math.round(wait / 1000)}s (not starting without it):`, error instanceof Error ? error.message : error);
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}

/** Keeps the rows in step with the data in memory. */
export class SplitSaver {
  private marked = new Map<string, number>(); // "<tenant> <part>" (or "root", or "<tenant> *" = look at every part) -> not before
  private saved = new Map<string, string>(); // row id -> hash of what is saved
  private timer: ReturnType<typeof setTimeout> | null = null;
  private timerAt = 0;
  private running: Promise<void> | null = null;
  private fails = 0;
  private sweepAt = 0;

  constructor(private db: () => SplitRoot, private wait = { soon: SOON_MS, later: LATER_MS, retry: 2000 }) {}

  /** Everything loaded is saved already: remember it, so only real changes are sent. */
  adopt(split: boolean, ids: string[] = []) {
    this.saved.clear();
    for (const id of ids) this.saved.set(id, "?"); // there, but not known to be right
    if (!split) return;
    for (const [id, text] of this.allRows()) this.saved.set(id, hash(text));
  }

  /** Something changed. later = router statistics, which may be sent together with the next ones. */
  touch(tenant: string | null, part = "*", later = false) {
    const key = tenant ? `${tenant} ${part}` : ROOT;
    const due = Date.now() + (later ? this.wait.later : this.wait.soon);
    this.marked.set(key, Math.min(due, this.marked.get(key) ?? Infinity));
    if (tenant) this.marked.set(`${tenant} core`, Math.min(due, this.marked.get(`${tenant} core`) ?? Infinity));
    this.plan(due);
  }

  private plan(at: number) {
    if (this.running) return; // it looks again when it is done
    if (this.timer && this.timerAt <= at) return;
    if (this.timer) clearTimeout(this.timer);
    this.timerAt = at;
    this.timer = setTimeout(() => { this.timer = null; void this.run(false); }, Math.max(0, at - Date.now()));
  }

  private text(tenant: string, part: string): string {
    const data = this.db().data[tenant];
    const v = data ? partValue(data, part) : undefined;
    return v === undefined ? '{"gone":true}' : `{"v":${JSON.stringify(v)}}`;
  }
  private rootText() {
    const { data: _data, ...rest } = this.db();
    void _data;
    return JSON.stringify(rest);
  }
  private *allRows(): Generator<[string, string]> {
    for (const [tenant, data] of Object.entries(this.db().data)) for (const part of partsOf(data)) yield [rowId(tenant, part), this.text(tenant, part)];
    yield [ROOT, this.rootText()];
  }

  /** One business after the other is compared with what is saved, so a change nobody announced is saved too. */
  sweep() {
    const ids = Object.keys(this.db().data);
    if (ids.length) this.touch(ids[this.sweepAt++ % ids.length], "*", true);
    if (this.sweepAt % 10 === 0) this.touch(null, "*", true);
  }

  /** Save what is due (all = everything that is waiting). */
  run(all: boolean): Promise<void> {
    if (this.running) return all ? this.running.then(() => this.run(true)) : this.running;
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    this.running = this.work(all).finally(() => {
      this.running = null;
      if (this.marked.size) this.plan(this.fails ? Date.now() + Math.min(30_000, this.wait.retry * 2 ** (this.fails - 1)) : Math.min(...this.marked.values()));
    });
    return this.running;
  }

  private async work(all: boolean) {
    const now = Date.now();
    const perTenant = new Map<string, Set<string>>();
    let root = false;
    for (const [key, due] of [...this.marked]) {
      if (!all && due > now) continue;
      this.marked.delete(key);
      if (key === ROOT) { root = true; continue; }
      const [tenant, part] = key.split(" ");
      const set = perTenant.get(tenant) ?? new Set<string>();
      perTenant.set(tenant, set.add(part));
    }
    // The list of businesses last: a new one is never listed before its data is there.
    const jobs = [...perTenant].map(([tenant, parts]) => () => this.saveTenant(tenant, parts));
    let ok = true;
    for (let i = 0; i < jobs.length; i += AT_ONCE) ok = (await Promise.all(jobs.slice(i, i + AT_ONCE).map((job) => job()))).every(Boolean) && ok;
    if (root) ok = (ok && (await this.send([[ROOT, this.rootText()]]))) || (this.again(ROOT), false);
    if (root && ok) await this.dropDeleted();
    this.fails = ok ? 0 : this.fails + 1;
  }

  private again(key: string) {
    if (!this.marked.has(key)) this.marked.set(key, Date.now());
  }

  private async saveTenant(tenant: string, wanted: Set<string>): Promise<boolean> {
    const data = this.db().data[tenant];
    if (!data) return true; // deleted: its rows go when the list of businesses is saved
    const start = rowId(tenant, "");
    const parts = wanted.has("*")
      ? new Set([...partsOf(data), ...[...this.saved.keys()].filter((id) => id.startsWith(start)).map((id) => id.slice(start.length))])
      : wanted;
    // Together in one request (one transaction), so a sale and its voucher are never apart.
    if (await this.send([...parts].map((part) => [rowId(tenant, part), this.text(tenant, part)] as [string, string]))) return true;
    for (const part of wanted) this.again(`${tenant} ${part}`);
    return false;
  }

  private async send(rows: [string, string][]): Promise<boolean> {
    const changed = rows.map(([id, text]) => ({ id, text, sum: hash(text) })).filter((r) => this.saved.get(r.id) !== r.sum);
    let batch: typeof changed = [], size = 0;
    const flush = async () => {
      if (!batch.length) return true;
      const sending = batch;
      batch = []; size = 0;
      if (!(await saveRows(sending))) return false;
      for (const r of sending) this.saved.set(r.id, r.sum);
      return true;
    };
    for (const r of changed) {
      if (size + r.text.length > MAX_BATCH && !(await flush())) return false;
      batch.push(r); size += r.text.length;
    }
    return flush();
  }

  private async dropDeleted() {
    const { tenants } = this.db();
    const gone = [...new Set([...this.saved.keys()].filter((id) => id.startsWith(PREFIX)).map((id) => id.split("|")[1]))].filter((t) => !tenants[t]);
    for (const tenant of gone) {
      if (!(await removeRows(`id=like.${encodeURIComponent(`${rowId(tenant, "")}*`)}`))) continue;
      for (const id of [...this.saved.keys()]) if (id.startsWith(rowId(tenant, ""))) this.saved.delete(id);
    }
  }

  /** Everything, compared with what is saved. */
  saveAll(): Promise<void> {
    for (const tenant of Object.keys(this.db().data)) this.marked.set(`${tenant} *`, 0);
    this.marked.set(ROOT, 0);
    return this.run(true);
  }

  get waiting() { return this.marked.size > 0 || !!this.running; }
}
