"use client";

// Router setups that were started but never finished (the admin showed the setup command, but the
// router has not reported back yet). They stay listed as Pending on the Routers page with Try again,
// which reopens the Add Router page with the same settings and the SAME setup link, so a command
// already pasted on the router still works. A setup leaves the list once the router finishes (the
// server then creates the router row with this token) or when the admin removes it.

import { useCallback } from "react";

import { usePersistedState } from "../context/usePersistedState";
import { persistNow } from "../context/syncClient";

export type RouterVendor = "MikroTik";

export type RouterSetupForm = {
  name: string;
  routerType: string;
  dnsName: string;
  siteChoice: string;
  newSiteName: string;
  hotspotEnabled: boolean;
  loginMode: "cloud" | "local";
  pppoeEnabled: boolean;
  pruneOn: boolean;
  pruneDays: number;
  hasWireless: boolean;
  wanInterface: string;
  lastPortFree: boolean;
  wifiSsid: string;
  peak: string;
  lanIpMode: "default" | "custom";
  lanIp: string;
};

export type RouterSetup = {
  token: string;
  vendor: RouterVendor;
  form: RouterSetupForm;
  startedAtMs: number;
  /** Last time the admin opened this setup's command. */
  updatedAtMs: number;
};

const KEY = "routerSetups";

export function useRouterSetups() {
  const [setups, setSetups] = usePersistedState<RouterSetup[]>(KEY, []);

  /** Add or refresh a setup (saved straight away, so it survives closing the page). */
  const saveSetup = useCallback(
    (setup: Omit<RouterSetup, "startedAtMs" | "updatedAtMs">) => {
      setSetups((current) => {
        const before = current.find((s) => s.token === setup.token);
        const now = Date.now();
        const entry: RouterSetup = { ...setup, startedAtMs: before?.startedAtMs ?? now, updatedAtMs: now };
        const next = [entry, ...current.filter((s) => s.token !== setup.token)];
        void persistNow(KEY, next);
        return next;
      });
    },
    [setSetups],
  );

  const removeSetup = useCallback(
    (token: string) => {
      setSetups((current) => {
        if (!current.some((s) => s.token === token)) return current;
        const next = current.filter((s) => s.token !== token);
        void persistNow(KEY, next);
        return next;
      });
    },
    [setSetups],
  );

  return { setups, saveSetup, removeSetup };
}
