// A screen sends only what it changed on a list ("patch"), not its whole copy. The change is put on top of
// the newest saved list, so two open screens never undo each other's work.
//
//   lists:   { by: "id", set: { <id>: {changed fields} }, unset: { <id>: ["field"] }, add: [{ row, front }], remove: ["id"], order?: ["id"] }
//   objects: { keys: { <key>: value }, drop: ["key"] }

type Row = Record<string, unknown>;
export type ListPatch = { by: string; set?: Record<string, Row>; unset?: Record<string, string[]>; add?: { row: Row; front?: boolean }[]; remove?: string[]; order?: string[] };
export type ObjectPatch = { keys: Row; drop?: string[] };

const plain = (v: unknown): v is Row => !!v && typeof v === "object" && !Array.isArray(v);
const own = (o: object | undefined, k: string) => !!o && Object.hasOwn(o, k);

/** The new value, or undefined when the patch does not fit what is saved (the screen then reloads its copy). */
export function applyPatch(current: unknown, patch: unknown): unknown {
  if (!plain(patch)) return undefined;
  if (plain(patch.keys)) {
    if (!plain(current)) return undefined;
    const out: Row = { ...current };
    for (const k of Array.isArray(patch.drop) ? patch.drop : []) delete out[String(k)];
    for (const [k, v] of Object.entries(patch.keys)) if (k !== "__proto__") out[k] = v;
    return out;
  }
  if (typeof patch.by !== "string" || !Array.isArray(current)) return undefined;
  const p = patch as unknown as ListPatch;
  const idOf = (r: unknown) => String((r as Row | null)?.[p.by] ?? "");
  const removed = new Set((p.remove ?? []).map(String));
  let rows = (current as Row[]).filter((r) => !removed.has(idOf(r))).map((r) => {
    const id = idOf(r);
    if (!own(p.set, id) && !own(p.unset, id)) return r;
    const next = { ...r, ...(own(p.set, id) ? p.set![id] : {}) };
    for (const f of own(p.unset, id) ? p.unset![id] : []) delete next[f];
    return next;
  });
  const have = new Set(rows.map(idOf));
  const added = (p.add ?? []).filter((a) => a && plain(a.row) && !have.has(idOf(a.row)));
  rows = [...added.filter((a) => a.front).map((a) => a.row), ...rows, ...added.filter((a) => !a.front).map((a) => a.row)];
  if (Array.isArray(p.order)) {
    const at = new Map(p.order.map((id, i) => [String(id), i]));
    // Rows this screen did not know about yet stay on top, in their own order.
    rows = rows.map((r, i) => ({ r, i, o: at.get(idOf(r)) ?? -1 })).sort((a, b) => a.o - b.o || a.i - b.i).map((x) => x.r);
  }
  return rows;
}
