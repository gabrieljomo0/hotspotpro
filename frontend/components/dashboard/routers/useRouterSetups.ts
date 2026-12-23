"use client";

// Router setups that were started but never finished (the admin showed the setup command, but the
// router has not reported back yet). They stay listed as Pending on the Routers page with Try again,
// which reopens the Add Router page with the same settings and the SAME setup link, so a command
// already pasted on the router still works. A setup leaves the list once the router finishes (the
// server then creates the router row with this token) or when the admin removes it.

import { useCallback } from "react";

import type { DeviceBrand } from "./deviceBrands";

import { usePersistedState } from "../context/usePersistedState";
import { persistNow } from "../context/syncClient";

export type RouterVendor = "MikroTik" | DeviceBrand;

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

/** Ruijie, TP-Link and Cudy. */
export type BrandSetupForm = {
  name: string;
  kind: string;
  siteChoice: string;
  newSiteName: string;
  /** The serial number (Ruijie) or MAC address. */
  serial: string;
  notes: string;
};

/**
 * How far the admin got before leaving:
 *   details — still filling in the form (never got the setup command / never saved)
 *   command — the setup command was shown (MikroTik), waiting for the router to finish
 */
export type SetupStage = "details" | "command";

type SetupBase = {
  token: string;
  stage?: SetupStage;
  startedAtMs: number;
  /** Last time the admin changed this setup or opened its command. */
  updatedAtMs: number;
};

export type RouterSetup = SetupBase &
  ({ vendor: "MikroTik"; form: RouterSetupForm } | { vendor: DeviceBrand; form: BrandSetupForm });

type NewSetup =
  | { token: string; stage?: SetupStage; vendor: "MikroTik"; form: RouterSetupForm }
  | { token: string; stage?: SetupStage; vendor: DeviceBrand; form: BrandSetupForm };

const KEY = "routerSetups";

export function useRouterSetups() {
  const [setups, setSetups] = usePersistedState<RouterSetup[]>(KEY, []);

  /** Add or refresh a setup (saved straight away, so it survives closing the page). */
  const saveSetup = useCallback(
    (setup: NewSetup) => {
      setSetups((current) => {
        const before = current.find((s) => s.token === setup.token);
        const now = Date.now();
        // Never step back from "command" to "details" for the same setup.
        const stage: SetupStage = before?.stage === "command" || setup.stage === "command" ? "command" : (setup.stage ?? "command");
        const entry = { ...setup, stage, startedAtMs: before?.startedAtMs ?? now, updatedAtMs: now } as RouterSetup;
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
