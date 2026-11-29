// The router's make and model as the router itself reports it (RouterOS board-name, e.g. "hAP ax S").
// Picked up when setup finishes and refreshed on every check-in, so nobody has to type it.

export function routerModel(router: { hardwareModel?: string | null }): string | null {
  const model = (router.hardwareModel ?? "").trim();
  return model && model !== "Unknown" ? model : null;
}

/** "MikroTik hAP ax S", or "MikroTik" until the router has reported its model. */
export function routerModelLabel(router: { hardwareModel?: string | null }): string {
  const model = routerModel(router);
  return model ? `MikroTik ${model}` : "MikroTik";
}
