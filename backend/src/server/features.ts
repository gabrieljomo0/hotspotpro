// New features the super admin releases to businesses (Platform Admin → New features).
// Until a feature is released only the super admin sees it: in their own dashboard, in a business they
// open with "Open its dashboard", and in agent views opened from there. Released = every business sees it.
import { platformSettings, setPlatformSettings } from "./store";

/** Every switchable feature. Keep in step with frontend/components/dashboard/shared/features.ts. */
export const FEATURE_KEYS = ["virtual-gateway", "analysis", "marketing", "client-sites", "isp-subscription", "arkesel-sms", "network-map", "tplink-cudy", "found-aps", "ip-binding", "rewards", "voucher-move", "running-out", "device-page", "slow-down"] as const;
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
const RELEASED_BY_UPDATE: Partial<Record<FeatureKey, string>> = { "network-map": "2026-12-23T15:00:00.000Z", "ip-binding": "2026-12-24T14:00:00.000Z", "device-page": "2026-12-27T12:32:00.000Z" };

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

/** The features one business sees: everything released, plus what it was given early. */
export function featuresFor(tenantId: string | null | undefined): FeatureKey[] {
  const states = featureStates();
  return FEATURE_KEYS.filter((k) => states[k].released || (!!tenantId && !!states[k].tenants?.includes(tenantId)));
}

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
