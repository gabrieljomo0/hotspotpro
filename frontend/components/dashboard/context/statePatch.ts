// Works out what THIS screen changed on a saved list, so only that is sent to the server (which puts it on
// top of the newest list). Two open screens then never undo each other's work. The server side is
// backend/src/server/statePatch.ts.

type Row = Record<string, unknown>;
export type StatePatch =
  | { by: string; set?: Record<string, Row>; unset?: Record<string, string[]>; add?: { row: Row; front?: boolean }[]; remove?: string[]; order?: string[] }
  | { keys: Row; drop?: string[] };

const plain = (v: unknown): v is Row => !!v && typeof v === "object" && !Array.isArray(v);
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** The field that names each row, when every row has its own. */
function rowKey(a: Row[], b: Row[]): string | null {
  for (const key of ["id", "code", "ip"]) {
    const unique = (rows: Row[]) => {
      const seen = new Set<string>();
      return rows.every((r) => {
        const v = plain(r) ? r[key] : undefined;
        if ((typeof v !== "string" && typeof v !== "number") || v === "" || seen.has(String(v))) return false;
        seen.add(String(v));
        return true;
      });
    };
    if (unique(a) && unique(b)) return key;
  }
  return null;
}

/** Both values as they came from JSON. Null: this value cannot be sent as changes (send all of it). */
export function makePatch(base: unknown, next: unknown): StatePatch | null {
  if (plain(base) && plain(next)) {
    const keys: Row = {};
    for (const [k, v] of Object.entries(next)) if (!Object.hasOwn(base, k) || !same(base[k], v)) keys[k] = v;
    const drop = Object.keys(base).filter((k) => !Object.hasOwn(next, k));
    return { keys, ...(drop.length ? { drop } : {}) };
  }
  if (!Array.isArray(base) || !Array.isArray(next)) return null;
  const by = rowKey(base as Row[], next as Row[]);
  if (!by) return null;
  const idOf = (r: Row) => String(r[by]);
  const old = new Map((base as Row[]).map((r) => [idOf(r), r]));
  const now = new Set((next as Row[]).map(idOf));
  const set: Record<string, Row> = {};
  const unset: Record<string, string[]> = {};
  const add: { row: Row; front?: boolean }[] = [];
  let metOld = false;
  for (const row of next as Row[]) {
    const id = idOf(row);
    const before = old.get(id);
    if (!before) {
      add.push(metOld ? { row } : { row, front: true });
      continue;
    }
    metOld = true;
    const changed: Row = {};
    for (const [f, v] of Object.entries(row)) if (!Object.hasOwn(before, f) || !same(before[f], v)) changed[f] = v;
    const gone = Object.keys(before).filter((f) => !Object.hasOwn(row, f));
    if (Object.keys(changed).length) set[id] = changed;
    if (gone.length) unset[id] = gone;
  }
  const remove = [...old.keys()].filter((id) => !now.has(id));
  // Would adding at the front / end give the same order? If not (rows were moved), send the order too.
  const plainOrder = [...add.filter((a) => a.front).map((a) => idOf(a.row)), ...(base as Row[]).map(idOf).filter((id) => now.has(id)), ...add.filter((a) => !a.front).map((a) => idOf(a.row))];
  const order = (next as Row[]).map(idOf);
  const moved = order.some((id, i) => id !== plainOrder[i]);
  return {
    by,
    ...(Object.keys(set).length ? { set } : {}),
    ...(Object.keys(unset).length ? { unset } : {}),
    ...(add.length ? { add } : {}),
    ...(remove.length ? { remove } : {}),
    ...(moved ? { order } : {}),
  };
}
