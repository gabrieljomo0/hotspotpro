// New features the super admin releases to businesses (Platform Admin → New features).
// Until a feature is released only the super admin sees it: in their own dashboard, in a business they
// open with "Open its dashboard", and in agent views opened from there. Released = every business sees it.
import { platformSettings, setPlatformSettings } from "./store";

/** Every switchable feature. Keep in step with frontend/components/dashboard/shared/features.ts. */
export const FEATURE_KEYS = ["virtual-gateway", "analysis", "marketing", "client-sites"] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];

export type FeatureState = { released: boolean; at?: string; by?: string };

export function featureStates(): Record<FeatureKey, FeatureState> {
  const saved = platformSettings().features ?? {};
  return Object.fromEntries(FEATURE_KEYS.map((k) => [k, saved[k] ?? { released: false }])) as Record<FeatureKey, FeatureState>;
}

/** The features every business sees. */
export function releasedFeatures(): FeatureKey[] {
  const states = featureStates();
  return FEATURE_KEYS.filter((k) => states[k].released);
}

export function setFeatureReleased(key: FeatureKey, released: boolean, by: string) {
  const saved = platformSettings().features ?? {};
  setPlatformSettings({ features: { ...saved, [key]: { released, at: new Date().toISOString(), by } } });
}
