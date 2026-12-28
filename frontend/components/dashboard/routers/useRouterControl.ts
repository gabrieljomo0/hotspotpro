"use client";

import { useEffect, useState } from "react";
import type { ControlInfo } from "./routerConnection";
import { watchRouters } from "./routerWatch";

/** How every router (or one router, with `ip`) is doing now, asked again every `intervalMs`. */
export function useRouterControl(ip?: string, intervalMs = ip ? 10_000 : 15_000) {
  const [all, setAll] = useState<Record<string, ControlInfo>>({});
  const [loaded, setLoaded] = useState(false);
  useEffect(() => watchRouters(ip ?? "", intervalMs, (routers) => { setAll(routers); setLoaded(true); }), [ip, intervalMs]);
  return { control: all, loaded };
}
