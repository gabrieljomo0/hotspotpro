"use client";
import { safeLoginName } from "@/lib/loginName";

import { randomText } from "@/components/dashboard/shared/random";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Copy, Eye, EyeOff, RefreshCw } from "lucide-react";

import { StatusLight } from "@/components/dashboard/routers/StatusLight";

import { useDashboard } from "@/components/dashboard/context/DashboardContext";
import { InfoTip } from "@/components/dashboard/shared/InfoTip";
import { HotspotSizingPanel } from "@/components/dashboard/routers/HotspotSizingPanel";
import { useRouterSetups, type RouterSetup } from "@/components/dashboard/routers/useRouterSetups";
import {
  DEFAULT_PEAK,
  parseLanIp,
  planFor,
  type PeakChoice,
} from "@/components/dashboard/routers/hotspotSizing";

type RouterType = "New Router" | "Existing Router";

const STEPS = [
  { label: "Connection", description: "Basic info" },
  { label: "Details", description: "Command" },
  { label: "Confirm", description: "Verify success" },
];

function generateToken(length = 80) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  return randomText(chars, length);
}

// What the router does, in order, once the command is run. Which stages
// appear depends on the router type and the services chosen.
type ProvisionStep = { id: string; label: string };

function buildProvisionSteps(routerType: RouterType, hotspot: boolean, pppoe: boolean): ProvisionStep[] {
  const steps: ProvisionStep[] = [
    { id: "received", label: "Command received by the router" },
    { id: "download", label: "Downloading the setup script from HotspotPro" },
    { id: "api", label: "Creating the HotspotPro API user" },
    { id: "tunnel", label: "Opening the secure WireGuard tunnel" },
  ];
  if (routerType === "New Router") {
    steps.push({ id: "network", label: "Setting up the bridge and IP addressing" });
    if (hotspot) steps.push({ id: "hotspot", label: "Starting the hotspot and DHCP server" });
    if (pppoe) steps.push({ id: "pppoe", label: "Starting the PPPoE server" });
  } else {
    steps.push({ id: "keep", label: "Leaving your existing configuration untouched" });
  }
  steps.push({ id: "radius", label: "Connecting RADIUS and firewall rules" });
  steps.push({ id: "checkin", label: "Router checking in with HotspotPro" });
  return steps;
}

const STEP_MS = 1400; // how long each stage takes to tick
const OPEN_DELAY_SECONDS = 3; // pause on "done" before the dashboard opens

function AddRouterForm() {
  const navigate = useRouter();
  const { routers, businessLocations, addRouter, addBusinessLocation, showToast, updateRouterCleanup, hotspotPolicySettings } = useDashboard();

  const [step, setStep] = useState(0);
  const [name, setName] = useState(`MikroTik-${routers.length + 1}`);
  const [routerType, setRouterType] = useState<RouterType>("New Router");
  const [dnsName, setDnsName] = useState("");

  const [siteChoice, setSiteChoice] = useState<string>(businessLocations[0]?.id ?? "");
  const [newSiteName, setNewSiteName] = useState("");
  // Set when "+ Add a new business / site" is picked, so the saved-sites default below leaves it alone.
  const [addingSite, setAddingSite] = useState(false);
  // Saved sites load just after the first render: pick the first one when it arrives.
  useEffect(() => {
    if (siteChoice !== "" || addingSite || businessLocations.length === 0) return;
    const first = businessLocations[0].id;
    const timer = window.setTimeout(() => setSiteChoice(first), 0);
    return () => window.clearTimeout(timer);
  }, [businessLocations, siteChoice, addingSite, newSiteName]);

  const [hotspotEnabled, setHotspotEnabled] = useState(true);
  const [loginMode, setLoginMode] = useState<"cloud" | "local">("local");
  const [radiusOn, setRadiusOn] = useState(false);
  const [pppoeEnabled, setPppoeEnabled] = useState(true);

  // Does the router have WiFi? If so, the name people will see when connecting.
  // Optional automatic clean-up of inactive voucher users.
  const [pruneOn, setPruneOn] = useState(false);
  const [pruneDays, setPruneDays] = useState(() => hotspotPolicySettings.pruneInactiveUsersAfterDays || 7);

  const [hasWireless, setHasWireless] = useState(true);
  // The port the ISP cable goes into. Always ether1 unless the owner says otherwise.
  const [wanInterface, setWanInterface] = useState("ether1");
  // The script counts the ports and keeps the highest numbered one out of the hotspot.
  const [lastPortFree, setLastPortFree] = useState(true);
  // WinBox stays open on the same network. There is no separate choice for it.
  const adminFromWan = true;
  const wanClean = /^(ether|sfp|sfp-sfpplus|sfpplus|lte|wlan|wifi|vlan|pppoe-out)[A-Za-z0-9._-]*$/.test(wanInterface.trim()) ? wanInterface.trim() : "ether1";
  // The Wi-Fi name starts as the router's name and follows it until the owner types their own.
  const [wifiSsid, setWifiSsid] = useState(() => `MikroTik-${routers.length + 1}`);
  const [ssidTouched, setSsidTouched] = useState(false);
  // Optional Wi-Fi password: empty keeps the Wi-Fi open, customers then log in on the portal.
  const [wifiPassword, setWifiPassword] = useState("");
  const [showWifiPassword, setShowWifiPassword] = useState(false);
  const wifiPasswordError =
    wifiPassword && (wifiPassword.length < 8 || wifiPassword.length > 63)
      ? "A Wi-Fi password needs 8 to 63 characters."
      : wifiPassword && /["$\\']/.test(wifiPassword)
        ? "Quotes, $ and backslashes cannot be used in the Wi-Fi password."
        : "";

  // Hotspot address range, chosen from how many people use it at once.
  // Default = recommended IP for the size; Custom = owner picks their own.
  const [peak, setPeak] = useState<PeakChoice>(DEFAULT_PEAK);
  const [lanIpMode, setLanIpMode] = useState<"default" | "custom">("default");
  const [lanIp, setLanIp] = useState("");

  const [started, setStarted] = useState(false);
  const [doneCount, setDoneCount] = useState(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [copied, setCopied] = useState<"mode" | "config" | null>(null);
  const startedAt = useRef(0);
  const finishedRef = useRef(false);

  // Coming from a site page ("Add a router to this site"): pick that site.
  // Saved sites load just after the first render, so wait until it is there.
  const sitePicked = useRef(false);
  useEffect(() => {
    if (sitePicked.current) return;
    const wanted = new URLSearchParams(window.location.search).get("site");
    if (!wanted) {
      sitePicked.current = true;
      return;
    }
    if (businessLocations.some((site) => site.id === wanted)) {
      sitePicked.current = true;
      setSiteChoice(wanted);
    }
  }, [businessLocations]);

  const provisioningToken = useRef(generateToken());

  // Unfinished setups are kept (Routers page → Pending → Try again). Opening one with ?resume=<token>
  // brings back its settings and its setup link, so a command already pasted on the router still works.
  const { setups, saveSetup, removeSetup } = useRouterSetups();
  const [resumed, setResumed] = useState(false);
  const resumeDone = useRef(false);
  useEffect(() => {
    if (resumeDone.current) return;
    const wanted = new URLSearchParams(window.location.search).get("resume");
    if (!wanted) {
      resumeDone.current = true;
      return;
    }
    const setup = setups.find((s): s is Extract<RouterSetup, { vendor: "MikroTik" }> => s.token === wanted && s.vendor === "MikroTik");
    if (!setup) return; // saved setups load just after the first render
    resumeDone.current = true;
    const f = setup.form;
    provisioningToken.current = setup.token;
    sitePicked.current = true;
    // Applied just after this render (state is not set synchronously inside an effect).
    window.setTimeout(() => {
      setName(f.name);
      setRouterType(f.routerType === "Existing Router" ? "Existing Router" : "New Router");
      setDnsName(f.dnsName);
      if (f.siteChoice) setSiteChoice(f.siteChoice);
      if (f.siteChoice === "__new__") setAddingSite(true);
      setNewSiteName(f.newSiteName);
      setHotspotEnabled(f.hotspotEnabled);
      setLoginMode(f.loginMode);
      setPppoeEnabled(f.pppoeEnabled);
      setPruneOn(f.pruneOn);
      setPruneDays(f.pruneDays);
      setHasWireless(f.hasWireless);
      setWanInterface(f.wanInterface);
      setLastPortFree(f.lastPortFree);
      setWifiSsid(f.wifiSsid);
      setSsidTouched(true);
      setPeak(f.peak as PeakChoice);
      setLanIpMode(f.lanIpMode);
      setLanIp(f.lanIp);
      setResumed(true);
    }, 0);
  }, [setups]);
  const peakPlan = planFor(peak);
  const lanInput = lanIpMode === "custom" && lanIp.trim() ? lanIp.trim() : peakPlan.lanIp;
  const lanParsed = parseLanIp(lanInput);
  const lanError =
    lanIpMode === "custom" && !lanIp.trim()
      ? "Enter the IP you want, like 192.168.10.1/24."
      : "error" in lanParsed
        ? lanParsed.error
        : "";
  const hotspotNetwork = "error" in lanParsed ? peakPlan.lanIp : lanParsed.network;
  const hotspotGatewayLabel = "error" in lanParsed ? peakPlan.lanIp : `${lanParsed.ip}/${lanParsed.prefix}`;
  const typedDns = dnsName
    .toLowerCase()
    .replace(/[^a-z0-9.-]/g, "")
    .replace(/^\.+|\.+$/g, "")
    .replace(/\.{2,}/g, ".")
    .slice(0, 48);
  // Default login name = the router's name made DNS-safe ("Kasoa Shop" -> kasoa-shop).
  const nameDns = name
    .toLowerCase()
    .replace(/[^a-z0-9.-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 48);
  // Manual DNS name wins when typed; otherwise fall back to a short name from the router name.
  // One that could be somebody's website gets ".wifi" instead (lib/loginName.ts).
  const loginDns = safeLoginName(typedDns) || nameDns;
  const pppoeNetwork = "192.168.91.0/24";

  // Always put WiFi on the hotspot bridge when the box has wireless — otherwise
  // clients join the SSID with free internet and never see the voucher page.
  const wifiQuery =
    hasWireless && wifiSsid.trim()
      ? `?wireless=yes&ssid=${encodeURIComponent(wifiSsid.trim())}`
      : hasWireless
        ? "?wireless=yes"
        : "?wireless=no";

  // The router downloads its script from THIS server, so the address in the
  // command is the one the dashboard is opened at (set HOTSPOTPRO_PUBLIC_URL
  // on the server if routers must reach it by a different address).
  const [origin, setOrigin] = useState("https://hotspotpro.com");
  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);
  const fetchMode = origin.startsWith("https") ? "https" : "http";

  // A router can't reach "localhost" (that is the router itself). When the
  // dashboard is opened on localhost, offer this computer's address on the
  // network instead, e.g. http://192.168.1.50:3000.
  const [suggestions, setSuggestions] = useState<{ address: string; origin: string; interface: string }[]>([]);
  const originIsLocal = /^https?:\/\/(localhost|127\.|\[::1\]|0\.0\.0\.0)/.test(origin);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/provision/address")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setSuggestions(data.candidates ?? []);
        if (data.configured) setOrigin(data.configured);
        else {
          // The router talks to the backend directly. On this computer that is the network address
          // on the backend's port, even when the dashboard itself is open on the website's port.
          const pageHost = (() => { try { return new URL(window.location.origin).hostname; } catch { return ""; } })();
          const onThisNetwork = /^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(pageHost) || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(pageHost);
          if (onThisNetwork) {
            const same = (data.candidates ?? []).find((item: { address: string }) => item.address === pageHost);
            const pick = same ?? data.candidates?.[0];
            if (pick) setOrigin(pick.origin);
          }
        }
      })
      .catch(() => undefined);
    fetch("/api/health")
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { radius?: string } | null) => {
        if (cancelled || !body) return;
        const on = body.radius === "on";
        setRadiusOn(on);
        if (on) setLoginMode("cloud");
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Check the script without a router, and (testing only) pretend a router ran it.
  type ScriptReport = { ok: boolean; errors: string[]; warnings: string[]; stats: { lines: number; steps: number } };
  const [scriptCheck, setScriptCheck] = useState<{ report: ScriptReport; script: string } | null>(null);
  const [checkError, setCheckError] = useState("");
  const [showScript, setShowScript] = useState(false);
  const checkWireless = hasWireless;

  async function runScriptCheck() {
    setCheckError("");
    try {
      const query = new URLSearchParams({ origin, wireless: checkWireless ? "yes" : "no", ssid: wifiSsid.trim() });
      const response = await fetch(`/api/provision/${provisioningToken.current}/check?${query}`);
      const body = await response.json();
      if (!response.ok) {
        setCheckError(body.message ?? "Could not check the script.");
        return;
      }
      setScriptCheck({ report: body.report, script: body.script });
    } catch {
      setCheckError("Could not reach the server.");
    }
  }

  function downloadScript() {
    if (!scriptCheck?.script) return;
    const blob = new Blob([scriptCheck.script], { type: "text/plain" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "hotspotpro-setup.rsc";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  const setupUrl = `${origin}/api/provision/${provisioningToken.current}${wifiQuery}`;
  const tlsFlag = fetchMode === "https" ? " check-certificate=no" : "";
  // :execute runs without y/N prompts — paste must never wait for the keyboard.
  const modeCommand = `:execute script={/system device-mode update mode=advanced}`;
  // Never use interactive /import in the Terminal — it stops on errors asking y/N ("in:").
  // Always :execute the import (no keyboard), then stream the output file so steps still show.
  const provisioningCommand = [
    `:put "HotspotPro: 1/4 preparing the internet port..."`,
    `:global hpFile "hotspotpro.rsc"`,
    `:do { /interface bridge port remove [find where interface=${wanClean}] } on-error={ }`,
    `:do { /ip dhcp-client add interface=${wanClean} disabled=no add-default-route=yes use-peer-dns=yes comment="HotspotPro WAN DHCP Client" } on-error={ }`,
    `:delay 8s`,
    `:put "HotspotPro: 2/4 downloading the setup script..."`,
    `:do { /tool fetch mode=${fetchMode} url="${setupUrl}" dst-path=$hpFile${tlsFlag} } on-error={ :delay 8s; /tool fetch mode=${fetchMode} url="${setupUrl}" dst-path=$hpFile${tlsFlag} }`,
    `:delay 2s`,
    `:if ([:len [/file find where name=("flash/" . $hpFile)]] > 0) do={ :set hpFile ("flash/" . $hpFile) }`,
    `:if ([:len [/file find where name=$hpFile]] > 0) do={ :put "HotspotPro: 3/4 running configuration (no keyboard needed) — steps print below..."; :do { /file remove [find where name=hotspotpro-import-out.txt] } on-error={ }; :execute script={/import file-name=$hpFile} file=hotspotpro-import-out.txt; :local hpN 0; :local hpLast 0; :local hpDone 0; :local hpIdle 0; :while ($hpN < 360 && $hpDone = 0) do={ :delay 1s; :set hpN ($hpN + 1); :do { :local c [/file get [find where name=hotspotpro-import-out.txt] contents]; :local len [:len $c]; :if ($len > $hpLast) do={ :put [:pick $c $hpLast $len]; :set hpLast $len; :set hpIdle 0 } else={ :set hpIdle ($hpIdle + 1) }; :if ([:typeof [:find $c "HotspotPro setup is complete"]] = "num") do={ :set hpDone 1 }; :if ($hpIdle > 25 && $hpLast > 0) do={ :set hpDone 1 } } on-error={ :set hpIdle ($hpIdle + 1); :if ($hpIdle > 40) do={ :set hpDone 1 } } }; :do { /file remove [find where name=hotspotpro-import-out.txt] } on-error={ }; :do { /file remove [find where name=$hpFile] } on-error={ }; :do { /file remove [find where name=("flash/" . $hpFile)] } on-error={ }; :put "HotspotPro: 4/4 setup finished on the router — no keyboard input needed." } else={ :put "HotspotPro: download failed. Check the URL and internet on this router." }`,
  ].join("; ");

  const provisionSteps = buildProvisionSteps(routerType, hotspotEnabled, pppoeEnabled);

  // With the HotspotPro server running, the command's link is registered with
  // it while this step is open, and the LAST stage ("router checking in")
  // only completes when the router really calls back. If the link could not be
  // registered the command does not work, so it is not shown: try again.
  const [serverMode, setServerMode] = useState(false);
  const [linkError, setLinkError] = useState("");
  const [linkTry, setLinkTry] = useState(0);
  const [serverDone, setServerDone] = useState(false);
  const [scriptFetched, setScriptFetched] = useState(false);
  const linkedIp = useRef<string | null>(null);
  // The model the router reported when it finished (e.g. "hAP ax S").
  const [detectedModel, setDetectedModel] = useState<string | null>(null);
  // Never treat setup as complete until the router reports /done when the API is available.
  const connected = started && doneCount >= provisionSteps.length && serverDone;
  // The form starts with a name of its own: only opening the page is not an unfinished setup.
  const [touched, setTouched] = useState(false);
  // Save the setup as soon as the admin starts filling in the form, so an add that is never finished
  // still shows as Pending (Routers page) and on the super admin's Unfinished routers page.
  useEffect(() => {
    if (step !== 0 || !touched || !name.trim() || !resumeDone.current) return;
    const timer = window.setTimeout(() => {
      saveSetup({
        token: provisioningToken.current,
        vendor: "MikroTik",
        stage: "details",
        form: {
          name, routerType, dnsName, siteChoice, newSiteName, hotspotEnabled, loginMode, pppoeEnabled,
          pruneOn, pruneDays, hasWireless, wanInterface, lastPortFree, wifiSsid, peak, lanIpMode, lanIp,
        },
      });
    }, 1500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, touched, name, routerType, dnsName, siteChoice, newSiteName, hotspotEnabled, loginMode, pppoeEnabled, pruneOn, pruneDays, hasWireless, wanInterface, lastPortFree, wifiSsid, peak, lanIpMode, lanIp]);

  useEffect(() => {
    if (step !== 1) return;
    saveSetup({
      token: provisioningToken.current,
      vendor: "MikroTik",
      stage: "command",
      form: {
        name, routerType, dnsName, siteChoice, newSiteName, hotspotEnabled, loginMode, pppoeEnabled,
        pruneOn, pruneDays, hasWireless, wanInterface, lastPortFree, wifiSsid, peak, lanIpMode, lanIp,
      },
    });
    let cancelled = false;
    fetch("/api/provision", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: provisioningToken.current,
        router: {
          name,
          routerType,
          dnsName: loginDns,
          hotspotEnabled,
          loginMode,
          hotspotNetwork: hotspotEnabled ? hotspotNetwork : "",
          hotspotGatewayIp: hotspotEnabled && !("error" in lanParsed) ? lanParsed.ip : undefined,
          pppoeEnabled,
          pppoeNetwork: pppoeEnabled ? pppoeNetwork : "",
          hasWireless: routerType === "New Router" ? hasWireless : undefined,
          wifiSsid: hasWireless ? wifiSsid.trim() : undefined,
          wifiPassword: hasWireless && wifiSsid.trim() && !wifiPasswordError ? wifiPassword : undefined,
          wanInterface: wanClean,
          managementPort: "",
          lastPortFree,
          adminFromWan,
        },
      }),
    })
      .then(async (response) => {
        const data = (await response.json().catch(() => ({}))) as { message?: string };
        if (cancelled) return;
        setServerMode(response.ok);
        setLinkError(response.ok ? "" : data.message ?? "The setup command could not be made ready.");
      })
      .catch(() => {
        if (!cancelled) setLinkError("No connection to the server. Check your internet.");
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, linkTry]);

  useEffect(() => {
    if (!serverMode || serverDone) return;
    const timer = window.setInterval(async () => {
      try {
        const response = await fetch(`/api/provision/${provisioningToken.current}/status`);
        if (!response.ok) return;
        const status = (await response.json()) as { fetched: boolean; done: boolean; routerIp?: string | null; model?: string | null };
        if (status.routerIp) linkedIp.current = status.routerIp;
        if (status.model) setDetectedModel(status.model);
        if (status.fetched) setScriptFetched(true);
        // Start the webpage loader only when the router actually downloads the script
        // (or finishes) — not when the user merely copies the paste command.
        if (status.fetched || status.done) startProvisioning();
        if (status.done) {
          setServerDone(true);
          setDoneCount(provisionSteps.length);
        }
      } catch {
        // try again on the next tick
      }
    }, 2000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverMode, serverDone, started]);

  // Tick stages as the router works. Hold the last stage until /done reports in.
  useEffect(() => {
    if (!started || connected) return;
    if (!serverDone && doneCount >= provisionSteps.length - 1) return;
    const delay =
      !scriptFetched
        ? STEP_MS * 2
        : !serverDone && doneCount >= provisionSteps.length - 2
          ? STEP_MS * 2
          : STEP_MS;
    const timer = window.setTimeout(() => {
      setDoneCount((count) => Math.min(count + 1, provisionSteps.length - (serverDone ? 0 : 1)));
    }, delay);
    return () => window.clearTimeout(timer);
  }, [started, doneCount, connected, serverMode, serverDone, scriptFetched, provisionSteps.length]);

  // Everything succeeded: say so, then open the router's dashboard.
  useEffect(() => {
    if (!connected) return;
    showToast("Router provisioned successfully.");
    setCountdown(OPEN_DELAY_SECONDS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected]);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      handleFinish();
      return;
    }
    const timer = window.setTimeout(() => setCountdown((value) => (value === null ? null : value - 1)), 1000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countdown]);

  function startProvisioning() {
    if (started) return;
    startedAt.current = Date.now();
    setDoneCount(0);
    setStarted(true);
  }

  function handleCopy(which: "mode" | "config") {
    navigator.clipboard?.writeText(which === "mode" ? modeCommand : provisioningCommand).catch(() => {});
    setCopied(which);
    window.setTimeout(() => setCopied(null), 1500);
    if (which === "config") {
      showToast("Paste the command in WinBox Terminal. This page waits until the router finishes setup.");
    }
  }

  function handleCheckNow() {
    if (!started) {
      showToast("Waiting for the router to download the script…");
    }
  }

  function handleBack() {
    // Leaving the command step stops the run.
    setStarted(false);
    setDoneCount(0);
    setCountdown(null);
    setServerDone(false);
    setServerMode(false);
    setLinkError("");
    setScriptFetched(false);
    setStep(0);
  }

  // Stop this add: forget the unfinished setup (no Pending entry) and switch off its setup link on the
  // server, so the command does nothing if it is pasted later.
  const [cancelling, setCancelling] = useState(false);
  const [cancelAsk, setCancelAsk] = useState(false);
  function handleCancel() {
    if (connected || cancelling) return;
    setCancelAsk(true);
  }
  async function confirmCancel() {
    setCancelAsk(false);
    if (connected || cancelling) return;
    setCancelling(true);
    finishedRef.current = true; // stop the auto-open after a late finish
    removeSetup(provisioningToken.current);
    try {
      const response = await fetch("/api/provision", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: provisioningToken.current }),
      });
      if (response.status === 409) {
        const data = (await response.json().catch(() => ({}))) as { message?: string };
        showToast(data.message ?? "The router already finished setup.");
        setCancelling(false);
        finishedRef.current = false;
        return;
      }
    } catch {
      /* the link expires by itself after 30 days */
    }
    showToast("Router setup cancelled.");
    navigate.push("/dashboards/configuration/routers");
  }

  function handleFinish() {
    if (finishedRef.current) return;
    finishedRef.current = true;
    removeSetup(provisioningToken.current);
    const openPortal = (ip: string) => {
      showToast("Router connected successfully. Opening the captive portal settings.");
      navigate.push(`/dashboards/configuration/routers/${encodeURIComponent(ip)}?tab=captive-portal&setup=done`);
    };
    if (linkedIp.current) {
      openPortal(linkedIp.current);
      return;
    }
    const newRouter = addRouter({
      name,
      routerType,
      dnsName: loginDns,
      hotspotEnabled,
      loginMode,
      hotspotNetwork: hotspotEnabled ? hotspotNetwork : "",
      hotspotGatewayIp: hotspotEnabled && !("error" in lanParsed) ? lanParsed.ip : undefined,
      pppoeEnabled,
      pppoeNetwork: pppoeEnabled ? pppoeNetwork : "",
      siteId: siteChoice && siteChoice !== "__new__" ? siteChoice : undefined,
      newSiteName: siteChoice === "__new__" ? newSiteName.trim() : undefined,
      hasWireless: routerType === "New Router" ? hasWireless : undefined,
      wanInterface: wanClean,
      managementPort: "",
      lastPortFree,
      adminFromWan,
      wifiSsid: hasWireless ? wifiSsid.trim() : undefined,
      provisioningToken: provisioningToken.current,
      provisioned: serverDone,
    });
    if (pruneOn) updateRouterCleanup(newRouter.ip, { pruneEnabled: true, pruneAfterDays: pruneDays }, true);
    openPortal(newRouter.ip);
  }

  const shown = connected ? 2 : step; // the Confirm dot lights up when provisioning is done

  const canContinue =
    name.trim().length > 0 &&
    loginDns.length > 0 &&
    (siteChoice === "__new__" ? newSiteName.trim().length > 0 : siteChoice !== "") &&
    !(routerType === "New Router" && hotspotEnabled && lanError) &&
    !(routerType === "New Router" && hasWireless && wifiSsid.trim().length === 0) &&
    !(hasWireless && wifiPasswordError);

  return (
    <section className="mx-auto w-full max-w-3xl" onChangeCapture={() => setTouched(true)}>
      <div className="mb-5 flex items-center gap-4">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-line bg-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brands/mikrotik.svg" alt="" className="h-9 w-9" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-faint">
            Routers <span className="mx-1">›</span> Add MikroTik
          </p>
          <h1 className="text-2xl font-black text-ink md:text-3xl">Add a MikroTik router</h1>
        </div>
      </div>

      {/* compact progress: three short pills */}
      <ol className="mb-6 flex items-center gap-2 text-xs font-bold">
        {STEPS.map((s, index) => (
          <li key={s.label} className="flex flex-1 items-center gap-2">
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                index < shown ? "bg-primary text-on-primary" : index === shown ? "bg-ink text-surface" : "bg-soft text-faint"
              }`}
            >
              {index < shown ? <Check size={13} /> : index + 1}
            </span>
            <span className={`hidden sm:inline ${index <= shown ? "text-ink" : "text-faint"}`}>{["Details", "Paste command", "Done"][index] ?? s.label}</span>
            {index < STEPS.length - 1 && <span className={`h-0.5 flex-1 rounded ${index < shown ? "bg-primary" : "bg-line"}`} />}
          </li>
        ))}
      </ol>

      {resumed && (
        <p className="mb-4 flex items-center gap-2 rounded-xl bg-soft px-4 py-3 text-sm font-semibold text-ink">
          Trying again: your earlier settings are filled in.
          <InfoTip label="About trying again">
            The setup command is the same one as before. Check the settings, press Continue, then paste the command on the router again.
          </InfoTip>
        </p>
      )}

      <div>
        {step === 0 && (
          <div className="space-y-4">
            <Section n={1} title="Router">
              <div className="grid gap-4 md:grid-cols-2">
                <label className="block">
                  <Label
                    text="Router name"
                    req
                    tip={
                      loginDns ? (
                        <>
                          Login name is <span className="font-mono">{loginDns}</span>
                          {typedDns ? " (the DNS name you typed)." : " (from the router name). You can change it under Login name."}
                        </>
                      ) : (
                        "This name has no letters or numbers to use as the login name, so enter a login name below."
                      )
                    }
                  />
                  <input
                    value={name}
                    onChange={(event) => {
                      setName(event.target.value);
                      if (!ssidTouched) setWifiSsid(event.target.value.slice(0, 32));
                    }}
                    placeholder="e.g., Shop"
                    className={inputCls}
                  />
                </label>

                <div>
                  <Label
                    text="Business / site"
                    req
                    tip="Routers in the same business share one captive portal design and hotspot setup. Pick an existing one, or create a new one for a different location."
                  />
                  {siteChoice === "__new__" ? (
                    <div className="flex items-center gap-2" data-testid="new-site-form">
                      <input
                        autoFocus
                        value={newSiteName}
                        onChange={(event) => setNewSiteName(event.target.value)}
                        placeholder="New site name, e.g., Kasoa Branch"
                        className={inputCls}
                      />
                      <button
                        type="button"
                        data-testid="new-site-cancel"
                        onClick={() => {
                          setAddingSite(false);
                          setNewSiteName("");
                          setSiteChoice(businessLocations[0]?.id ?? "");
                        }}
                        className="shrink-0 rounded-xl border border-line px-3 py-2.5 text-sm font-semibold text-ink-2 hover:bg-soft"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <select value={siteChoice} onChange={(event) => setSiteChoice(event.target.value)} className={inputCls} data-testid="site-select">
                        {businessLocations.length === 0 && <option value="">No sites yet</option>}
                        {businessLocations.map((site) => (
                          <option key={site.id} value={site.id}>
                            {site.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        data-testid="add-site"
                        onClick={() => {
                          setAddingSite(true);
                          setSiteChoice("__new__");
                        }}
                        className="shrink-0 rounded-xl border border-line-strong px-3 py-2.5 text-sm font-bold text-ink hover:bg-soft"
                      >
                        + Add site
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4">
                <Label
                  text="Router type"
                  req
                  tip={
                    routerType === "New Router"
                      ? "New router: a fresh setup. Full provisioning configures bridges, IPs, DHCP and hotspot services."
                      : "Existing router: keeps everything already on it (hotspot users, user profiles, Wi-Fi and other settings). Its hotspots open your HotspotPro login page instead of their old one, people already online carry on, and your vouchers and packages are added to it."
                  }
                />
                <Seg
                  value={routerType}
                  options={[["New Router", "New router"], ["Existing Router", "Existing router"]] as const}
                  onChange={(v) => setRouterType(v)}
                />
              </div>

              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <label className="block" data-testid="wan-field">
                  <Label text="Internet port" tip="The internet cable normally uses port 1 (ether1). Change it only if the cable is in a different port." />
                  <input value={wanInterface} onChange={(event) => setWanInterface(event.target.value)} placeholder="ether1" className={`${inputCls} font-mono`} />
                  {wanInterface.trim() && wanClean !== wanInterface.trim() && (
                    <span className="mt-1 block text-xs text-[#dc2626]">Not a valid port name, so ether1 will be used.</span>
                  )}
                </label>

                <label className="block">
                  <Label
                    text="Login name"
                    tip={
                      <>
                        Customers open <span className="font-mono">http://{loginDns || "…"}</span> on the captive portal. Leave it empty to use the router name
                        {nameDns ? <> (<span className="font-mono">{nameDns}</span>)</> : null}, or type your own, e.g. <span className="font-mono">login.wifi</span>. A website name like shop.com becomes shop.wifi, because phones would look for the real website.
                      </>
                    }
                  />
                  <div className="flex h-11 items-center rounded-xl border border-line bg-surface px-3 text-sm focus-within:border-focus">
                    <span className="shrink-0 text-faint">http://</span>
                    <input
                      value={dnsName}
                      onChange={(event) =>
                        setDnsName(
                          event.target.value
                            .toLowerCase()
                            .replace(/[^a-z0-9.-]/g, "")
                            .replace(/\.{2,}/g, ".")
                            .slice(0, 48),
                        )
                      }
                      placeholder={nameDns || "enter a login name"}
                      className="ml-1 w-full bg-transparent font-mono outline-none"
                    />
                  </div>
                  {!nameDns && !dnsName && <span className="mt-1 block text-xs text-[#dc2626]">Type a login name, e.g. login.wifi.</span>}
                </label>
              </div>

              {routerType === "New Router" && (
                <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-soft-2 px-4 py-3" data-testid="mgmt-field">
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                    Keep the last port free for my computer
                    <InfoTip label="About the last port">
                      The script counts the ethernet ports on the router. Port 1 is the internet cable unless you change it. The last port stays out of the hotspot so your computer can reach the router. Turn this off if that port should be part of the hotspot.
                    </InfoTip>
                  </span>
                  <input type="checkbox" checked={lastPortFree} onChange={(event) => setLastPortFree(event.target.checked)} className="h-5 w-5 accent-[#1a1a1a]" />
                </div>
              )}

            </Section>

            {routerType === "New Router" && (
              <Section n={2} title="Wi-Fi">
                <div data-testid="wireless-card">
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                      This router has Wi-Fi
                      <InfoTip label="About Wi-Fi">Turn this on if your MikroTik has built-in wireless. You can switch Wi-Fi on or off later from the router page.</InfoTip>
                    </span>
                    <Switch on={hasWireless} onToggle={() => setHasWireless((current) => !current)} testId="wireless-switch" label="This router has WiFi" />
                  </div>
                  {hasWireless && (
                    <div className="mt-4 grid gap-4 md:grid-cols-2">
                      <label className="block">
                        <Label text="Wi-Fi name" req tip="The network name people see when they connect. It is the router name unless you type your own." />
                        <input
                          value={wifiSsid}
                          onChange={(event) => {
                            setWifiSsid(event.target.value);
                            setSsidTouched(true);
                          }}
                          maxLength={32}
                          data-testid="wifi-ssid"
                          placeholder="e.g., Kasoa Free WiFi"
                          className={inputCls}
                        />
                      </label>
                      {wifiSsid.trim() && (
                        <label className="block" data-testid="wifi-password-field">
                          <Label
                            text="Wi-Fi password"
                            tip="Optional. Empty = open Wi-Fi: people join freely and then log in with a voucher (the usual hotspot setup). With a password, they need it to join first."
                          />
                          <div className="relative">
                            <input
                              type={showWifiPassword ? "text" : "password"}
                              value={wifiPassword}
                              onChange={(event) => setWifiPassword(event.target.value)}
                              maxLength={63}
                              autoComplete="new-password"
                              data-testid="wifi-password"
                              placeholder="Empty = open Wi-Fi"
                              className={`${inputCls} pr-11`}
                            />
                            <button
                              type="button"
                              data-testid="wifi-password-eye"
                              aria-label={showWifiPassword ? "Hide password" : "Show password"}
                              aria-pressed={showWifiPassword}
                              onClick={(event) => {
                                event.preventDefault();
                                setShowWifiPassword((v) => !v);
                              }}
                              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted hover:text-ink"
                            >
                              {showWifiPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                            </button>
                          </div>
                          {wifiPasswordError && <span className="mt-1 block text-xs text-[#dc2626]">{wifiPasswordError}</span>}
                        </label>
                      )}
                    </div>
                  )}
                </div>
              </Section>
            )}

            {routerType === "New Router" && (
              <Section n={3} title="Services">
                <div className="flex flex-wrap gap-2" data-testid="service-chips">
                  <ServiceChip
                    label="Hotspot"
                    on={hotspotEnabled}
                    onToggle={() => setHotspotEnabled((current) => !current)}
                    tip={
                      <>
                        Wi-Fi hotspot for public access. <span className="font-mono" data-testid="hotspot-network">Network: {hotspotNetwork} · Gateway: {hotspotGatewayLabel}</span>
                      </>
                    }
                  />
                  <ServiceChip
                    label="PPPoE"
                    on={pppoeEnabled}
                    onToggle={() => setPppoeEnabled((current) => !current)}
                    tip={
                      <>
                        Wired customers dial in on the hotspot. Logins stay on the router. <span className="font-mono">Network: {pppoeNetwork}</span>
                      </>
                    }
                  />
                </div>

                {hotspotEnabled && (
                  <div className="mt-4">
                    <Label text="How customers log in" tip="Choose where voucher logins are checked. You can change this later." />
                    <Seg
                      value={loginMode}
                      options={[["cloud", "Cloud RADIUS"], ["local", "Local"]] as const}
                      tips={{
                        cloud: radiusOn
                          ? "HotspotPro checks every voucher login online. Vouchers, time and data are managed from the dashboard, and a voucher works on all your routers. The router needs internet for new logins."
                          : "Not available on this server yet, so use Local for now.",
                        local:
                          "Vouchers and packages are copied onto the router, and the router checks every login itself. Logins keep working even when the internet to HotspotPro is down.",
                      }}
                      onChange={(id) => {
                        if (id === "cloud" && !radiusOn) {
                          showToast("Cloud RADIUS needs a host with public UDP 1812/1813. Deploy with HOTSPOTPRO_RADIUS=on, then pick Cloud again.");
                          setLoginMode("local");
                          return;
                        }
                        setLoginMode(id);
                      }}
                    />
                  </div>
                )}

                {hotspotEnabled && (
                  <>
                    <HotspotSizingPanel
                      peak={peak}
                      onPeak={(next) => {
                        setPeak(next);
                        if (lanIpMode === "default") setLanIp("");
                      }}
                    />
                    <div className="mt-4" data-testid="lan-ip-choice">
                      <Label
                        text="Hotspot IP address"
                        tip="The gateway customers use on Wi-Fi. Keep the recommended address, or set your own if you already use a specific range. Do not use 192.168.88.x: that stays for WinBox admin. Private ranges only (10.x, 172.16–31.x, 192.168.x)."
                      />
                      <div className="inline-flex w-full rounded-xl bg-soft p-1">
                        <button
                          type="button"
                          role="radio"
                          aria-checked={lanIpMode === "default"}
                          data-testid="lan-ip-default"
                          onClick={() => {
                            setLanIpMode("default");
                            setLanIp("");
                          }}
                          className={`flex-1 rounded-lg px-3 py-2 text-sm font-bold transition ${lanIpMode === "default" ? "bg-surface text-ink shadow" : "text-muted hover:text-ink"}`}
                        >
                          Recommended <span className="font-mono font-semibold">{peakPlan.lanIp}</span>
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={lanIpMode === "custom"}
                          data-testid="lan-ip-custom"
                          onClick={() => {
                            setLanIpMode("custom");
                            if (!lanIp.trim()) setLanIp(peakPlan.lanIp);
                          }}
                          className={`flex-1 rounded-lg px-3 py-2 text-sm font-bold transition ${lanIpMode === "custom" ? "bg-surface text-ink shadow" : "text-muted hover:text-ink"}`}
                        >
                          My own
                        </button>
                      </div>
                      {lanIpMode === "custom" && (
                        <label className="mt-3 block">
                          <input
                            data-testid="lan-ip-input"
                            value={lanIp}
                            onChange={(event) => setLanIp(event.target.value.trim())}
                            placeholder={peakPlan.lanIp}
                            aria-label="Gateway IP / size"
                            className={`${inputCls} max-w-md font-mono`}
                          />
                          {lanError ? (
                            <span className="mt-1 block text-xs text-[#dc2626]">{lanError}</span>
                          ) : "error" in lanParsed ? null : (
                            <span className="mt-1 block text-xs text-muted">
                              DHCP {lanParsed.poolStart}–{lanParsed.poolEnd} (~{lanParsed.usableHosts} addresses)
                            </span>
                          )}
                        </label>
                      )}
                    </div>
                  </>
                )}
              </Section>
            )}

            <Section n={routerType === "New Router" ? 4 : 2} title="Clean-up">
              <div data-testid="prune-card">
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                    Prune inactive users
                    <InfoTip label="About pruning">
                      Removes users who logged in once but have not been online again since their first day. They go to the Trash, where you can restore them for 7 days. More clean-up options are under the router&apos;s Hotspot → Clean-up tab.
                    </InfoTip>
                  </span>
                  <Switch on={pruneOn} onToggle={() => setPruneOn((current) => !current)} testId="prune-switch" label="Remove inactive users" />
                </div>
                {pruneOn && (
                  <label className="mt-3 flex items-center gap-2 text-sm text-ink-2">
                    First logged in more than
                    <input
                      data-testid="prune-days"
                      type="number"
                      min={1}
                      max={365}
                      value={pruneDays}
                      onChange={(event) => setPruneDays(Math.max(1, Math.min(365, Math.floor(Number(event.target.value) || 1))))}
                      className="h-10 w-20 rounded-lg border border-line-strong bg-surface px-2 text-center text-sm text-ink outline-none focus:border-focus"
                    />
                    days ago
                  </label>
                )}
              </div>
            </Section>

            <div className="sticky bottom-3 z-10 flex items-center gap-2 rounded-2xl border border-line bg-surface/95 p-3 shadow-lg backdrop-blur">
              <button
                type="button"
                onClick={() => navigate.push("/dashboards/configuration/routers")}
                className="rounded-xl border border-line bg-surface px-5 py-2.5 text-sm font-bold text-ink-2 hover:bg-soft"
              >
                Back
              </button>
              <span className="ml-auto" />
              <button
                type="button"
                data-testid="cancel-setup"
                disabled={cancelling}
                onClick={handleCancel}
                className="rounded-xl px-4 py-2.5 text-sm font-bold text-[#b91c1c] hover:bg-[#fef2f2] disabled:opacity-50"
              >
                Cancel setup
              </button>
              <button
                type="button"
                disabled={!canContinue}
                onClick={() => setStep(1)}
                className="rounded-xl bg-primary px-6 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                Continue
              </button>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            {/* 1. the command */}
            <Section n={1} title="Paste this in WinBox">
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="flex items-center gap-1.5 text-sm text-ink-2">
                  WinBox → <strong className="text-ink">New Terminal</strong> → paste
                  <InfoTip label="About the command">
                    Paste this once. It downloads and imports the setup by itself, so do not type anything (no y/N). Leave the internet cable in {wanClean} and keep WinBox open until it prints that setup finished.
                  </InfoTip>
                </p>
                <button
                  type="button"
                  data-testid="copy-command"
                  disabled={!serverMode}
                  onClick={() => handleCopy("config")}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-on-primary hover:bg-primary-hover disabled:opacity-40"
                >
                  {copied === "config" ? <Check size={15} /> : <Copy size={15} />}
                  {copied === "config" ? "Copied" : "Copy"}
                </button>
              </div>
              <code
                data-testid="command-text"
                className="block max-h-32 overflow-y-auto whitespace-pre-wrap break-all rounded-xl bg-[#111] px-4 py-3 font-mono text-xs text-[#e5e5e5]"
              >
                {serverMode ? provisioningCommand : linkError ? "The command is not ready." : "Getting the command ready…"}
              </code>
              {linkError && (
                <p role="alert" data-testid="command-error" className="mt-3 flex flex-wrap items-center gap-3 text-sm font-semibold text-red-600">
                  {linkError}
                  <button type="button" onClick={() => { setLinkError(""); setLinkTry((n) => n + 1); }} className="rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-sm font-bold text-ink hover:bg-soft">
                    Try again
                  </button>
                </p>
              )}

              <div className="mt-4 rounded-xl border border-line bg-soft-2 p-4" data-testid="mode-box">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <p className="flex items-center gap-1.5 text-sm font-bold text-ink">
                    Mode command
                    <InfoTip label="About the mode command">
                      Only if the terminal says device mode is not allowed. Paste this after the configuration command, unplug the power cord for 10 seconds, restore power, then paste the configuration command again.
                    </InfoTip>
                  </p>
                  <button
                    type="button"
                    data-testid="copy-mode"
                    onClick={() => handleCopy("mode")}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-line-strong bg-surface px-3 py-1.5 text-sm font-bold text-ink hover:bg-soft"
                  >
                    {copied === "mode" ? <Check size={14} /> : <Copy size={14} />}
                    {copied === "mode" ? "Copied" : "Copy"}
                  </button>
                </div>
                <code
                  data-testid="mode-text"
                  className="block whitespace-pre-wrap break-all rounded-lg bg-[#111] px-4 py-2.5 font-mono text-xs text-[#e5e5e5]"
                >
                  {modeCommand}
                </code>
              </div>
            </Section>

            {/* 2. live progress */}
            <Section n={2} title={connected ? "Done" : "Setting up"}>
              <div data-testid="provision-progress">
                <style>{`
                  @keyframes hp-step-fade {
                    0% { opacity: 0; transform: translateY(8px); }
                    14% { opacity: 1; transform: translateY(0); }
                    78% { opacity: 1; transform: translateY(0); }
                    100% { opacity: 0; transform: translateY(-6px); }
                  }
                  @keyframes hp-step-hold {
                    0% { opacity: 0; transform: translateY(8px); }
                    20% { opacity: 1; transform: translateY(0); }
                    100% { opacity: 1; transform: translateY(0); }
                  }
                `}</style>
                <div className="flex flex-col items-center gap-5 sm:flex-row">
                  {(() => {
                    const pct = Math.round((doneCount / provisionSteps.length) * 100);
                    const R = 54;
                    const C = 2 * Math.PI * R;
                    return (
                      <div className="relative h-28 w-28 shrink-0">
                        <svg viewBox="0 0 128 128" className="h-full w-full -rotate-90">
                          <circle cx="64" cy="64" r={R} fill="none" stroke="#e6e6e6" strokeWidth="10" />
                          <circle
                            data-testid="provision-ring"
                            cx="64"
                            cy="64"
                            r={R}
                            fill="none"
                            stroke={connected ? "#16a34a" : "#1a1a1a"}
                            strokeWidth="10"
                            strokeLinecap="round"
                            strokeDasharray={C}
                            strokeDashoffset={C * (1 - pct / 100)}
                            style={{ transition: "stroke-dashoffset 600ms ease" }}
                          />
                        </svg>
                        <span data-testid="provision-percent" className="absolute inset-0 flex items-center justify-center text-2xl font-black text-ink">
                          {pct}%
                        </span>
                      </div>
                    );
                  })()}
                  <div className="min-w-0 flex-1 text-center sm:text-left">
                    <p className="flex items-center justify-center gap-2 text-base font-bold text-ink sm:justify-start">
                      {connected ? (
                        <>
                          <StatusLight online /> Router connected
                        </>
                      ) : started ? (
                        "Configuring your router…"
                      ) : (
                        <>
                          Waiting for the paste
                          <InfoTip label="About waiting">
                            Paste the configuration command in WinBox Terminal. This page moves on by itself when the router downloads the setup. Check now only refreshes the status.
                          </InfoTip>
                        </>
                      )}
                    </p>
                    <div className="mt-1 min-h-[1.75rem]">
                      {connected ? (
                        <p data-testid="provision-status" className="text-sm text-ink-2">
                          <span data-testid="detected-model">{detectedModel ? `MikroTik ${detectedModel}` : "MikroTik"}</span> is ready.
                        </p>
                      ) : !started ? (
                        <p data-testid="provision-status" className="text-sm text-muted">Nothing received from the router yet.</p>
                      ) : (
                        (() => {
                          const holdLast = serverMode && !serverDone && doneCount >= provisionSteps.length - 1;
                          const index = Math.min(doneCount, provisionSteps.length - 1);
                          const current = provisionSteps[index];
                          return (
                            <p
                              key={`${current.id}-${doneCount}`}
                              data-testid="provision-step-current"
                              className="inline-flex items-center gap-2 text-sm font-semibold text-ink-2"
                              style={{
                                animation: holdLast ? "hp-step-hold 0.55s ease forwards" : `hp-step-fade ${STEP_MS}ms ease forwards`,
                              }}
                            >
                              <RefreshCw size={14} className="shrink-0 animate-spin text-muted" />
                              {current.label}
                            </p>
                          );
                        })()
                      )}
                    </div>
                    {!started && !connected && (
                      <button
                        type="button"
                        data-testid="check-now"
                        onClick={handleCheckNow}
                        className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-xs font-bold text-ink hover:bg-soft"
                      >
                        <RefreshCw size={13} /> Check now
                      </button>
                    )}
                  </div>
                </div>

                {connected && (
                  <div data-testid="provision-success" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-soft p-4">
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                      <span data-testid="open-countdown">
                        {countdown !== null && countdown > 0 ? `Opening the captive portal in ${countdown}…` : "Opening the captive portal…"}
                      </span>
                      <InfoTip label="About the next step">
                        The captive portal settings open next, so you can set the login page customers see.
                        {!detectedModel && " The router model appears after its first check-in."}
                      </InfoTip>
                    </p>
                    <button
                      type="button"
                      data-testid="finish-setup"
                      onClick={handleFinish}
                      className="rounded-xl bg-primary px-6 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-hover"
                    >
                      Next
                    </button>
                  </div>
                )}
              </div>
            </Section>

            {/* 3. extras, folded away */}
            <div data-testid="setup-extras" className="overflow-hidden rounded-2xl border border-line bg-surface">
              <p className="flex items-center gap-1.5 border-b border-line-soft px-5 py-3 text-xs font-bold uppercase tracking-wider text-faint">
                More
                <InfoTip label="About these options">You do not need these for a normal setup.</InfoTip>
              </p>

              <details className="group border-b border-line-soft px-5 py-3" data-testid="provision-review">
                <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-ink">
                  What the command sets up
                  <ChevronDown size={16} className="text-muted transition group-open:rotate-180" />
                </summary>
                <dl className="mt-3 grid gap-2 text-xs text-ink-2 sm:grid-cols-2">
                  <div><dt className="text-faint">Internet port</dt><dd className="font-mono">{wanClean}</dd></div>
                  <div><dt className="text-faint">Customer bridge</dt><dd className="font-mono">hotspotpro-bridge</dd></div>
                  <div><dt className="text-faint">Hotspot</dt><dd className="font-mono">{hotspotEnabled ? hotspotNetwork : "Off"}</dd></div>
                  <div><dt className="text-faint">Gateway and DNS</dt><dd className="font-mono">{hotspotEnabled && !("error" in lanParsed) ? lanParsed.ip : "—"} · 8.8.8.8, 8.8.4.4</dd></div>
                  <div><dt className="text-faint">Login name</dt><dd className="font-mono">{loginDns}</dd></div>
                  <div><dt className="text-faint">Vouchers</dt><dd className="font-mono">{loginMode === "cloud" ? "Cloud" : "On the router"}</dd></div>
                  <div><dt className="text-faint">PPPoE</dt><dd className="font-mono">{pppoeEnabled ? `${pppoeNetwork} on the customer bridge` : "Off"}</dd></div>
                </dl>
              </details>

              <details data-testid="router-address" open={originIsLocal} className="group border-b border-line-soft px-5 py-3">
                <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-ink">
                  <span className="flex items-center gap-1.5">
                    Server address for the router
                    <InfoTip label="About the server address">
                      The router downloads its setup from this address, so it must be one the router can reach, such as http://192.168.1.50:4000. If Windows asks whether to allow Node.js on private networks, allow it, or the paste will not download.
                    </InfoTip>
                  </span>
                  <ChevronDown size={16} className="text-muted transition group-open:rotate-180" />
                </summary>
                <input
                  data-testid="origin-input"
                  aria-label="Server address for the router"
                  value={origin}
                  onChange={(e) => {
                    setOrigin(e.target.value.trim().replace(/\/+$/, ""));
                    setScriptCheck(null);
                  }}
                  className="mt-3 h-11 w-full rounded-xl border border-line-strong px-3 font-mono text-sm outline-none focus:border-focus"
                />
                {suggestions.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {suggestions.map((item) => (
                      <button
                        key={item.origin}
                        type="button"
                        onClick={() => {
                          setOrigin(item.origin);
                          setScriptCheck(null);
                        }}
                        className="rounded-lg border border-line-strong bg-surface px-2.5 py-1 font-mono text-xs text-ink-2 hover:bg-soft"
                      >
                        {item.origin} <span className="text-faint">({item.interface})</span>
                      </button>
                    ))}
                  </div>
                )}
                {originIsLocal && (
                  <p data-testid="localhost-warning" className="mt-3 rounded-lg bg-tint p-3 text-xs font-semibold text-ink">
                    A router can never reach localhost. Pick or type this computer&apos;s network address above first.
                  </p>
                )}
              </details>

              <details data-testid="script-test" className="group px-5 py-3">
                <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-ink">
                  <span className="flex items-center gap-1.5">
                    Check the script
                    <InfoTip label="About checking the script">Builds the exact script the router would download and checks it for mistakes.</InfoTip>
                  </span>
                  <ChevronDown size={16} className="text-muted transition group-open:rotate-180" />
                </summary>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="check-script"
                    onClick={runScriptCheck}
                    className="rounded-lg bg-primary px-3 py-2 text-xs font-bold text-on-primary hover:bg-primary-hover"
                  >
                    Check script
                  </button>
                  {scriptCheck?.script && (
                    <>
                      <button type="button" data-testid="show-script" onClick={() => setShowScript((v) => !v)} className="rounded-lg border border-line-strong bg-surface px-3 py-2 text-xs font-bold text-ink-2 hover:bg-soft">
                        {showScript ? "Hide script" : "Show script"}
                      </button>
                      <button type="button" data-testid="download-script" onClick={downloadScript} className="rounded-lg border border-line-strong bg-surface px-3 py-2 text-xs font-bold text-ink-2 hover:bg-soft">
                        Download .rsc
                      </button>
                    </>
                  )}
                </div>
                {checkError && <p data-testid="check-error" className="mt-3 text-xs font-semibold text-ink">{checkError}</p>}
                {scriptCheck && (
                  <div data-testid="check-result" className="mt-3 rounded-lg border border-line p-3">
                    <p className="text-sm font-bold text-ink">
                      {scriptCheck.report.ok
                        ? `Script looks good: ${scriptCheck.report.stats.steps} steps, ${scriptCheck.report.stats.lines} lines.`
                        : `${scriptCheck.report.errors.length} problem${scriptCheck.report.errors.length === 1 ? "" : "s"} found.`}
                    </p>
                    {scriptCheck.report.errors.map((message) => (
                      <p key={message} className="mt-1 text-xs text-ink">✗ {message}</p>
                    ))}
                    {scriptCheck.report.warnings.map((message) => (
                      <p key={message} className="mt-1 text-xs text-ink-2">! {message}</p>
                    ))}
                  </div>
                )}
                {showScript && scriptCheck?.script && (
                  <pre data-testid="script-text" className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-[#111] p-3 text-[11px] text-[#e5e5e5]">{scriptCheck.script}</pre>
                )}
              </details>
            </div>

            {!connected && (
              <div className="sticky bottom-3 z-10 flex items-center gap-2 rounded-2xl border border-line bg-surface/95 p-3 shadow-lg backdrop-blur">
                <button
                  type="button"
                  onClick={handleBack}
                  className="rounded-xl border border-line bg-surface px-5 py-2.5 text-sm font-bold text-ink-2 hover:bg-soft"
                >
                  Back
                </button>
                <span className="ml-auto" />
                <button
                  type="button"
                  data-testid="cancel-setup"
                  disabled={cancelling}
                  onClick={handleCancel}
                  className="rounded-xl px-4 py-2.5 text-sm font-bold text-[#b91c1c] hover:bg-[#fef2f2] disabled:opacity-50"
                >
                  Cancel setup
                </button>
                <button type="button" disabled className="cursor-not-allowed rounded-xl bg-line-strong px-6 py-2.5 text-sm font-bold text-white">
                  Next
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {cancelAsk && (
        <div className="fixed inset-0 z-[600] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Cancel adding this router" data-testid="cancel-dialog">
          <button type="button" aria-label="Keep setting up" className="absolute inset-0" onClick={() => setCancelAsk(false)} />
          <div className="relative z-10 w-full max-w-sm rounded-2xl bg-surface p-6 shadow-2xl">
            <h3 className="flex items-center gap-1.5 text-lg font-bold text-ink">
              Cancel adding this router?
              <InfoTip label="About cancelling">
                {started || scriptFetched
                  ? "The router already started its setup. HotspotPro stops waiting for it and it is not added to your routers. Settings it already applied stay on the router until you reset it."
                  : "Nothing is saved, and the setup command stops working if it is pasted later."}
              </InfoTip>
            </h3>
            <p className="mt-1 text-sm text-muted">{name.trim() || "This router"} will not be added.</p>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                data-testid="cancel-confirm"
                onClick={() => void confirmCancel()}
                className="rounded-xl bg-[#dc2626] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#b91c1c]"
              >
                Yes, cancel
              </button>
              <button
                type="button"
                data-testid="cancel-keep"
                onClick={() => setCancelAsk(false)}
                className="rounded-xl border border-line bg-surface px-5 py-2.5 text-sm font-bold text-ink-2 hover:bg-soft"
              >
                Keep setting up
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

// Small layout pieces for the first step (kept outside the page so inputs keep focus).
const inputCls = "h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-focus";
function Label({ text, req, tip }: { text: string; req?: boolean; tip?: ReactNode }) {
  return (
    <span className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-ink">
      {text}
      {req && <span className="text-[#dc2626]">*</span>}
      {tip && <InfoTip label={`About ${text}`}>{tip}</InfoTip>}
    </span>
  );
}
function Switch({ on, onToggle, testId, label }: { on: boolean; onToggle: () => void; testId?: string; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      data-testid={testId}
      aria-label={label}
      onClick={onToggle}
      className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-primary" : "bg-line-strong"}`}
    >
      <span className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-transform ${on ? "translate-x-5" : "translate-x-0.5"}`} />
    </button>
  );
}
function Section({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-5 md:p-6">
      <p className="mb-4 flex items-center gap-2.5 text-base font-bold text-ink">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-ink text-xs font-bold text-surface">{n}</span>
        {title}
      </p>
      {children}
    </div>
  );
}
/** A compact on/off pill: tap the name to switch it; (i) explains it. */
function ServiceChip({ label, on, onToggle, tip }: { label: string; on: boolean; onToggle: () => void; tip: ReactNode }) {
  return (
    <div
      className={`inline-flex items-center rounded-full border transition ${on ? "border-primary bg-primary text-on-primary" : "border-line-strong bg-surface text-ink-2"}`}
    >
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        data-testid={`service-${label.toLowerCase()}`}
        onClick={onToggle}
        className="inline-flex items-center gap-2 py-1.5 pl-2 pr-1 text-sm font-bold"
      >
        <span className={`flex h-5 w-5 items-center justify-center rounded-full ${on ? "bg-white text-[#16a34a]" : "border border-line-strong"}`}>
          {on && <Check size={12} strokeWidth={3} />}
        </span>
        {label}
        <span className={`text-[11px] font-semibold ${on ? "opacity-70" : "text-faint"}`}>{on ? "On" : "Off"}</span>
      </button>
      <InfoTip label={`About ${label}`} className={`mr-1.5 ${on ? "[&_button]:text-on-primary/70" : ""}`}>
        {tip}
      </InfoTip>
    </div>
  );
}

function Seg<T extends string>({
  value,
  options,
  onChange,
  tips,
}: {
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  /** Optional (i) text per option, shown beside its label. */
  tips?: Partial<Record<T, ReactNode>>;
}) {
  return (
    <div className="inline-flex w-full rounded-xl bg-soft p-1">
      {options.map(([id, label], i) => (
        <div
          key={id}
          className={`flex flex-1 items-center rounded-lg transition ${value === id ? "bg-surface text-ink shadow" : "text-muted hover:text-ink"}`}
        >
          <button type="button" onClick={() => onChange(id)} className="flex-1 px-3 py-2 text-sm font-bold">
            {label}
          </button>
          {tips?.[id] && (
            <InfoTip label={`About ${label}`} className="mr-2" align={i === options.length - 1 ? "right" : "left"}>
              {tips[id]}
            </InfoTip>
          )}
        </div>
      ))}
    </div>
  );
}


export default function AddRouterPage() {
  return (
    <AddRouterForm />
  );
}
