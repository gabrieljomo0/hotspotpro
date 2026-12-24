// Load balancing and failover: the commands a MikroTik gets for every mode.
import { lineReportLines, multiWanLines, multiWanStamp, type IspLink } from "../src/server/multiWan";

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => { if (ok) passed += 1; else failed += 1; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  ${String(detail).slice(0, 500)}`}`); };
const line = (n: number, more: Partial<IspLink> = {}): IspLink => ({ interface: `ether${n}`, connectionType: "DHCP", healthCheckIp: n % 2 ? "8.8.8.8" : "1.1.1.1", ...more });

/** Quotes and brackets close, in the line and in every piece of code the router parses at run time. */
function broken(code: string): string {
  const open: string[] = [];
  const pair: Record<string, string> = { "}": "{", "]": "[", ")": "(" };
  for (let i = 0; i < code.length; i += 1) {
    const c = code[i];
    if (c === '"') {
      let inner = "";
      for (i += 1; i < code.length && code[i] !== '"'; i += 1) {
        if (code[i] === "\\") { i += 1; inner += code[i]; } else inner += code[i];
      }
      if (i >= code.length) return `open quote: ${code.slice(0, 120)}`;
      if (/\[:parse $/.test(code.slice(0, i - 1).replace(/"(?:\\.|[^"\\])*$/, ""))) { const bad = broken(inner); if (bad) return bad; }
    } else if ("{[(".includes(c)) open.push(c);
    else if (pair[c] && open.pop() !== pair[c]) return `bracket ${c}: ${code.slice(Math.max(0, i - 80), i + 20)}`;
  }
  return open.length ? `left open ${open.join("")}: ${code.slice(0, 120)}` : "";
}
const text = (mode: string, links: IspLink[], mgmt = "") => multiWanLines(mode, links, mgmt).join("\n").replace(/\\"/g, '"').replace(/\\\$/g, "$");
const count = (s: string, part: string) => s.split(part).length - 1;

const modes = ["Single WAN", "Load Balancing", "Failover", "Load Balancing + Failover"];
const bad = modes.flatMap((mode) => [[line(1)], [line(1), line(2)], [line(1), line(2, { connectionType: "Static", gateway: "41.10.0.1", address: "41.10.0.2/29" })], [1, 2, 3, 4, 5].map((n) => line(n))].flatMap((links) => multiWanLines(mode, links).map(broken).filter(Boolean)));
check("every mode with one to five lines gives commands that close properly", bad.length === 0, bad[0]);

const both = text("Load Balancing + Failover", [line(1), line(2)]);
const tables = both.match(/\/ip route add [^}]*routing-table=[^}]*/g) ?? [];
check("sharing with failover checks the internet behind each modem, not only the modem", tables.length === 4 && tables.every((r) => /gateway=(8\.8\.8\.8|1\.1\.1\.1) target-scope=11/.test(r) && r.includes("check-gateway=ping")), tables.join("\n"));
check("each line is first in its own table and backup in the other", /gateway=8\.8\.8\.8 [^}]*hpwan1 distance=1 /.test(both) && /gateway=1\.1\.1\.1 [^}]*hpwan1 distance=2 /.test(both) && /gateway=1\.1\.1\.1 [^}]*hpwan2 distance=1 /.test(both) && /gateway=8\.8\.8\.8 [^}]*hpwan2 distance=2 /.test(both));
check("customers are split between the lines", both.includes(":2/0 ") && both.includes(":2/1 "));
check("FastTrack leaves shared connections alone", both.includes("fasttrack-connection") && both.includes("connection-mark=no-mark }"));
check("a route that is already right is not written again", !/else=\{ \/ip route set/.test(both) && both.includes('gateway]] != $hpWanG) do={ /ip route set $r gateway=$hpWanG }'));
check("two modems with the same address are told apart by port", both.includes('($hpWanG . "%ether1")') && both.includes('($hpWanG . "%ether2")'));

const over = text("Failover", [line(1), line(2)]);
check("failover: first line first, second waits, both checked", /gateway=8\.8\.8\.8 target-scope=11 distance=1 check-gateway=ping/.test(over) && /gateway=1\.1\.1\.1 target-scope=11 distance=2 check-gateway=ping/.test(over) && !over.includes("per-connection-classifier"));
check("failover does not touch FastTrack", !over.includes("fasttrack"));
const one = text("Single WAN", [line(1), line(2)]);
check("single line: only the first port is used", !one.includes("ether2") && !one.includes("check-gateway"));

check("the fixed address from Router settings is only dropped when a line can replace it", !both.includes('route remove [find where comment~"HotspotPro WAN"]') && /status=bound\]\] > 0\) do=\{ \/ip route remove \[find where comment="HotspotPro WAN"\]/.test(both));
const fixed = text("Failover", [line(1), line(2, { connectionType: "Static", gateway: "41.10.0.1", address: "41.10.0.2/29", dnsServers: "9.9.9.9" })]);
check("a static line gets its own address and gateway", fixed.includes("/ip address add address=41.10.0.2/29 interface=ether2") && fixed.includes(':set hpWanG "41.10.0.1"'));
check("name servers of both lines are kept", fixed.includes("servers=9.9.9.9,8.8.8.8,1.1.1.1"));
check("a wrong static address is left out, never sent", !text("Failover", [line(1), line(2, { connectionType: "Static", gateway: "41.10.0.1", address: '1.2.3.4/24" ; /system reset' })]).includes("reset"));

const five = [1, 2, 3, 4, 5].map((n) => line(n));
const probes = [...text("Failover", five).matchAll(/dst-address=(\d+\.\d+\.\d+\.\d+)\/32/g)].map((m) => m[1]);
check("five lines get five different, real health check hosts", new Set(probes).size === 5 && probes.every((ip) => ["8.8.8.8", "1.1.1.1", "9.9.9.9", "8.8.4.4", "1.0.0.1"].includes(ip)), probes.join());
const cfg = (links: IspLink[]) => /:if \(\$hpWanCfg != "([^"]+)"/.exec(multiWanLines("Load Balancing + Failover", links).join("\n"))?.[1] ?? "";
const five2 = [...five.slice(0, 4), line(5, { healthCheckIp: "4.2.2.1" })];
check("a change to the fifth line still reaches the router", cfg(five).length <= 120 && cfg(five) !== cfg(five2), cfg(five));
check("routers already set up keep their stamp, so the update does not drop their internet", cfg([line(1), line(2)]) === "LoadBalancingFailover|ether1:d::8.8.8.8:1,ether2:d::1.1.1.1:1" && count(multiWanStamp("Failover", [line(1)]), "|") === 1);
check("the management port is never an internet line", !text("Failover", [line(1), line(2)], "ether2").includes("interface=ether2"));

const report = lineReportLines("Failover", [line(1), line(2)], "", "https://x.test", "tok");
check("the line report closes properly and tests each line through its own route", report.every((l) => !broken(l)) && report.join("\n").includes('probe 2" && active') && report.join("\n").includes("/ping 1.1.1.1 "), report.map(broken).find(Boolean));
check("no report without internet lines, one line for Single WAN", lineReportLines("Failover", [], "", "https://x.test", "tok").length === 0 && !lineReportLines("Single WAN", [line(1), line(2)], "", "https://x.test", "tok").join().includes("ether2"));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
