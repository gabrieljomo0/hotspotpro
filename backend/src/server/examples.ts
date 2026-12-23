// The example agents and applications early versions came with (their ids start with "sample-"),
// and the example texts those versions saved in a new business's settings.

import { addAudit, currentTenantId, forEachTenant, getState, listAccounts, platformSettings, setPlatformSettings, setState, tenantData } from "./store";

const isExample = (id: unknown) => typeof id === "string" && id.startsWith("sample-");

/** Lists and per-agent records that can hold something about an example agent. */
const SLICES = [
  "agents", "approvalRequests", "applicationFiles", "agentApplicationFiles", "notifiedApplications", "agentActivity", "agentChats", "agentCollections",
  "agentEmails", "agentPayments", "agentPayouts", "agentPermissionDefaults", "agentSettingsDefaults", "agentSmsLog", "agentSummaries", "agentSummarySent",
  "agentTickets", "agentVoucherAlertLog",
];

const aboutExample = (row: unknown) => isExample(row) || (!!row && typeof row === "object" && (isExample((row as { id?: unknown }).id) || isExample((row as { agentId?: unknown }).agentId)));

/** The value without anything about an example agent. */
function without(value: unknown): unknown {
  if (Array.isArray(value)) return value.filter((row) => !aboutExample(row));
  if (!value || typeof value !== "object") return value;
  const out = Object.fromEntries(Object.entries(value).filter(([key]) => !isExample(key)));
  if (Array.isArray(out.own)) out.own = out.own.filter((id: unknown) => !isExample(id));
  return out;
}

/** How many example agents and applications a business still has. */
export function countExamples(tenantId: string): number {
  const state = tenantData(tenantId)?.state ?? {};
  const ids = new Set<string>();
  for (const key of ["agents", "approvalRequests"]) {
    const rows = state[key]?.value;
    if (Array.isArray(rows)) for (const row of rows as { id?: unknown }[]) if (isExample(row?.id)) ids.add(String(row.id));
  }
  return ids.size;
}

/** Take the example agents out of the current business, with everything recorded about them. */
export function removeExamples(): number {
  const count = countExamples(currentTenantId() ?? "");
  for (const key of SLICES) {
    const value = getState(key)?.value;
    if (value === undefined) continue;
    const next = without(value);
    if (JSON.stringify(next) !== JSON.stringify(value)) setState(key, next, "server");
  }
  return count;
}

const OLD_EMAIL = "support@hotspotpro.com";
const last9 = (v: unknown) => String(v ?? "").replace(/\D/g, "").slice(-9);

/**
 * One time: early versions saved example web addresses in every new business, and the platform owner's own
 * number and email as its support details. They are emptied, so each owner fills in their own. The platform
 * owner's business keeps its support details, and its example agents until they press "Remove examples".
 */
export function tidyExampleTexts(now = Date.now()): number {
  if (platformSettings().examplesTidied) return 0;
  const supers = listAccounts().filter((a) => a.role === "superadmin");
  const own = new Set(supers.map((a) => a.tenantId));
  const numbers = new Set<string>();
  for (const id of own) numbers.add(last9((tenantData(id)?.state.branding?.value as { supportNumber?: string } | undefined)?.supportNumber));
  numbers.delete("");
  let count = 0;
  forEachTenant((tenant) => {
    let changed = false;
    for (const key of ["branding", "hotspotSettings"]) {
      const value = getState(key)?.value;
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      const next = { ...(value as Record<string, unknown>) };
      for (const [name, v] of Object.entries(next)) if (typeof v === "string" && v.startsWith("https://hotspotpro.example.com/")) next[name] = "";
      if (key === "branding" && !own.has(tenant.id)) {
        if (next.supportEmail === OLD_EMAIL) next.supportEmail = "";
        if (numbers.has(last9(next.supportNumber))) next.supportNumber = "";
      }
      if (JSON.stringify(next) === JSON.stringify(value)) continue;
      setState(key, next, "server");
      changed = true;
    }
    if (!own.has(tenant.id) && removeExamples() > 0) changed = true;
    if (!changed) return;
    count += 1;
    addAudit({ type: "examples", text: `Took the leftover example texts out of "${tenant.name}"`, tenantId: tenant.id });
  }, { includeSuspended: true });
  setPlatformSettings({ examplesTidied: { at: new Date(now).toISOString(), count } });
  return count;
}
