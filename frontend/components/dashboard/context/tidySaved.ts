// Rows made elsewhere (an agent who applied on the login page, an older version) can miss lists the pages
// go through. Fill them in as they arrive, so one such row never stops a page from opening.

type Row = Record<string, unknown>;

const NEEDED: Record<string, () => Row> = {
  agents: () => ({ devices: [], permissions: {}, limits: { dailySalesLimit: 0, dailyVoucherLimit: 0, maxDevices: 0, maxConcurrentSessions: 0 } }),
  voucherBatches: () => ({ codes: [], routerIps: [], assignedAgentIds: [] }),
  packages: () => ({ routerIps: [], pushedToAgentIds: [] }),
};

export function tidySaved<T>(name: string, value: T): T {
  const needed = NEEDED[name]?.();
  if (!needed || !Array.isArray(value)) return value;
  let changed = false;
  const rows = (value as Row[]).filter((row) => row || !(changed = true)).map((row) => {
    const missing = Object.entries(needed).filter(([field]) => row[field] === undefined || row[field] === null);
    if (missing.length === 0) return row;
    changed = true;
    return { ...row, ...Object.fromEntries(missing) };
  });
  return changed ? (rows as unknown as T) : value;
}
