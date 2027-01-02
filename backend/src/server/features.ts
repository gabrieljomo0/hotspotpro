// New features the super admin releases to businesses (Platform Admin → New features).
// Until a feature is released it is seen only in the super admin's own business and in accounts marked "Testing account"
// (Super admin → a business → Controls). A business the super admin opens shows what its owner sees, nothing more.
// Released = every business sees it.
import type { Session } from "./auth";
import { currentTenantId, getTenant, listAccounts, platformSettings, setPlatformSettings } from "./store";

/** Every switchable feature. Keep in step with frontend/components/dashboard/shared/features.ts. */
export const FEATURE_KEYS = ["virtual-gateway", "analysis", "marketing", "client-sites", "isp-subscription", "arkesel-sms", "network-map", "tplink-cudy", "found-aps", "ip-binding", "rewards", "voucher-move", "running-out", "device-page", "slow-down", "more-sms", "buy-sms", "invoices", "portal-ads", "buyer-sms"] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];

export type FeatureState = {
  released: boolean;
  at?: string;
  by?: string;
  /** Test steps the super admin ticked off. */
  checks?: string[];
  /** Businesses given it early, before it is released to everyone. */
  tenants?: string[];
};

/** Released with the update itself. The switch on the New features page still turns it off and on afterwards. */
const RELEASED_BY_UPDATE: Partial<Record<FeatureKey, string>> = { "network-map": "2026-12-23T15:00:00.000Z", "ip-binding": "2026-12-24T14:00:00.000Z", "device-page": "2026-12-27T12:32:00.000Z", invoices: "2026-12-29T21:53:00.000Z", "portal-ads": "2026-12-29T22:01:00.000Z", "client-sites": "2026-12-29T22:01:00.000Z", "buyer-sms": "2027-01-02T16:00:00.000Z" };

export function featureStates(): Record<FeatureKey, FeatureState> {
  const saved = platformSettings().features ?? {};
  return Object.fromEntries(
    FEATURE_KEYS.map((k) => {
      const state = saved[k] ?? { released: false };
      // "at" is only there once someone used the switch: from then on the switch decides.
      const at = state.at ? undefined : RELEASED_BY_UPDATE[k];
      return [k, at ? { ...state, released: true, at } : state];
    }),
  ) as Record<FeatureKey, FeatureState>;
}

/** The features every business sees. */
export function releasedFeatures(): FeatureKey[] {
  const states = featureStates();
  return FEATURE_KEYS.filter((k) => states[k].released);
}

/** The features one business sees: everything released, plus what it was given early. A testing account has them all. */
export function featuresFor(tenantId: string | null | undefined): FeatureKey[] {
  const states = featureStates();
  const all = !!tenantId && !!getTenant(tenantId)?.testing;
  return FEATURE_KEYS.filter((k) => all || states[k].released || (!!tenantId && !!states[k].tenants?.includes(tenantId)));
}

/** Where features are tested before their release: the super admin's own business, and testing accounts. */
export function isTestingPlace(tenantId: string | null | undefined, session?: Session | null): boolean {
  if (!tenantId) return false;
  const tenant = getTenant(tenantId);
  if (tenant?.testing) return true;
  if (session?.sup && session.via !== "installer" && session.tid === tenantId) return true;
  return !!tenant?.ownerAccountId && listAccounts().some((a) => a.id === tenant.ownerAccountId && a.role === "superadmin");
}

/** What this business sees only because it is a place for testing. */
export function testingFor(tenantId: string | null | undefined, session?: Session | null): FeatureKey[] {
  if (!isTestingPlace(tenantId, session)) return [];
  const states = featureStates();
  return FEATURE_KEYS.filter((k) => !states[k].released && !states[k].tenants?.includes(tenantId!));
}

/** May the business this request is for use the feature: it has it, or it is a place for testing. */
export const featureOn = (key: FeatureKey, tenantId: string | null | undefined = currentTenantId(), session?: Session | null): boolean =>
  featuresFor(tenantId).includes(key) || isTestingPlace(tenantId, session);

/** Give a feature early to these businesses only (Platform Admin → New features → Early access). */
export function setFeatureTenants(key: FeatureKey, tenants: string[]) {
  const saved = platformSettings().features ?? {};
  const current = saved[key] ?? { released: false };
  setPlatformSettings({ features: { ...saved, [key]: { ...current, tenants: [...new Set(tenants)].slice(0, 500) } } });
}

export function setFeatureReleased(key: FeatureKey, released: boolean, by: string) {
  const saved = platformSettings().features ?? {};
  setPlatformSettings({ features: { ...saved, [key]: { ...(saved[key] ?? {}), released, at: new Date().toISOString(), by } } });
}

/** Tick or untick one of a feature's test steps (Platform Admin → New features). */
export function setFeatureCheck(key: FeatureKey, check: string, done: boolean) {
  const saved = platformSettings().features ?? {};
  const current = saved[key] ?? { released: false };
  const checks = new Set(current.checks ?? []);
  if (done) checks.add(check);
  else checks.delete(check);
  setPlatformSettings({ features: { ...saved, [key]: { ...current, checks: [...checks].slice(0, 50) } } });
}
