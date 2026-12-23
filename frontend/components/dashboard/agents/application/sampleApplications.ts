// Older versions could fill the Applications tab with example people. That is gone; this only
// recognises the ones already saved, so the "Remove examples" button can take them out.
export const SAMPLE_PREFIX = "sample-";

export function isSampleId(id: string) {
  return id.startsWith(SAMPLE_PREFIX);
}
