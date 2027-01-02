"use client";

// Super admin -> Messages. Everyone you can reach, in four groups:
//   Account holders: business owners who created an account.
//   Agents and installers: the ones businesses added.
//   WiFi clients: everyone who bought a voucher online, at any business.
// Text or email a whole group (or the ones you pick), share the group's WhatsApp invite link, open a WhatsApp
// chat with one person, download the list. Dashboard notices for account holders are on Announcements.

import Link from "next/link";
import { useMemo, useState } from "react";
import { Download, Megaphone, MessageCircle, Search, Send } from "lucide-react";

import { Badge, Card, Loading, Table, Td, api, inputClass, downloadPdf, intlDigits, primaryButton, quietButton, useApi, when, PageInfo } from "../ui";

type Holder = { name: string; email: string; phone: string; business: string; tenantId: string; createdAt: string };
type Installer = { name: string; email: string; phone: string; business: string; tenantId: string };
type Client = { phone: string; email: string; business: string; tenantId: string; purchases: number; lastAt: string; optIn: boolean };
type Data = { holders: Holder[]; agents: Installer[]; installers: Installer[]; clients: Client[]; groups: { owners: string; agents: string; installers: string }; emailReady: boolean };
type Audience = "holders" | "agents" | "installers" | "clients";

const LABEL: Record<Audience, string> = { holders: "Account holders", agents: "Agents", installers: "Installers", clients: "WiFi clients" };

export default function MessagesPage() {
  const { data, error } = useApi<Data>("/api/super/contacts", 0);
  const [audience, setAudience] = useState<Audience>("holders");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [subject, setSubject] = useState("");
  const [by, setBy] = useState<"sms" | "email">("sms");
  const [addLink, setAddLink] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");

  const rows = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    const list: Array<{ key: string; name: string; phone: string; email: string; business: string; extra: string; ok: boolean }> =
      audience === "holders"
        ? data.holders.map((h, i) => ({ key: `h${i}`, name: h.name, phone: h.phone, email: h.email, business: h.business, extra: `Joined ${when(h.createdAt)}`, ok: true }))
        : audience === "agents" || audience === "installers"
          ? data[audience].map((r, i) => ({ key: `i${i}`, name: r.name, phone: r.phone, email: r.email, business: r.business, extra: "", ok: true }))
          : data.clients.map((c, i) => ({ key: `c${i}`, name: "", phone: c.phone, email: c.email, business: c.business, extra: `${c.purchases} purchase${c.purchases === 1 ? "" : "s"} · last ${when(c.lastAt)}`, ok: c.optIn }));
    return list.filter((r) => !q || `${r.name} ${r.phone} ${r.email} ${r.business}`.toLowerCase().includes(q));
  }, [data, audience, query]);

  if (!data) return <Loading error={error} />;

  const link = audience === "holders" ? data.groups.owners || data.groups.installers : audience === "clients" ? "" : data.groups[audience]; // people who buy WiFi join no group
  const email = by === "email";
  const emails = [...new Set(rows.filter((r) => r.ok).map((r) => r.email.trim().toLowerCase()).filter((e) => e.includes("@")))];
  const reachable = email ? emails.length : new Set(rows.filter((r) => r.ok).map((r) => intlDigits(r.phone)).filter((p) => p.length >= 9)).size;

  async function send() {
    if (email && subject.trim().length < 3) return setResult("Write the subject first.");
    if (message.trim().length < 5) return setResult("Write the message first.");
    setBusy(true);
    setResult("");
    try {
      const text = addLink && link ? `${message.trim()}${email ? "\n\n" : " "}Join our WhatsApp group: ${link}` : message.trim();
      const r = await api<{ sent: number; skipped: number; failed: number; detail?: string }>("/api/super/contacts", {
        method: "POST",
        body: JSON.stringify(email ? { audience, channel: "email", subject, message: text, emails: query.trim() ? emails : undefined } : { audience, message: text, phones: query.trim() ? rows.map((x) => x.phone) : undefined }),
      });
      setResult(`Sent to ${r.sent}.${r.skipped ? ` ${r.skipped} skipped (did not agree to messages).` : ""}${r.failed ? ` ${r.failed} failed (${r.detail || "check your SMS account"}).` : ""}`);
      if (r.sent) setMessage("");
    } catch (e) {
      setResult(e instanceof Error ? e.message : "Could not send.");
    }
    setBusy(false);
  }

  return (
    <>
      <PageInfo>Reach the people on HotspotPro: account holders (businesses that created an account), agents, installers, and WiFi clients (everyone who bought a voucher
        online, also in the list when they did not agree to messages). The WhatsApp button beside a person opens a chat with the message you wrote. Texts go through your own SMS account and start with &quot;HotspotPro:&quot;. Connect it, and email, under Message setup.</PageInfo>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(Object.keys(LABEL) as Audience[]).map((a) => {
          const n = data[a].length;
          return (
            <button
              key={a}
              type="button"
              data-testid={`aud-${a}`}
              onClick={() => {
                setAudience(a);
                if (a === "clients") setMessage((m) => m.slice(0, 300));
                setResult("");
              }}
              className={`rounded-xl border p-4 text-left ${audience === a ? "border-focus bg-surface ring-1 ring-focus" : "border-line bg-surface hover:bg-soft"}`}
            >
              <p className="text-xs font-semibold text-muted">{LABEL[a]}</p>
              <p className="text-2xl font-bold text-ink">{n}</p>
            </button>
          );
        })}
      </div>

      <Card>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-bold text-ink">
              {email ? "Email" : "Text"} {query.trim() ? `the ${rows.length} shown` : `all ${LABEL[audience].toLowerCase()}`} ({reachable} with {email ? "an email" : "a number"}{audience === "clients" ? " who agreed to messages" : ""})
            </p>
            <span className="inline-flex overflow-hidden rounded-lg border border-line-strong text-sm font-semibold">
              {(["sms", "email"] as const).map((x) => (
                <button key={x} type="button" aria-pressed={by === x} data-testid={`by-${x}`} onClick={() => { setBy(x); setResult(""); if (x === "sms") setMessage((m) => m.slice(0, 300)); }} className={`px-3 py-1.5 ${by === x ? "bg-primary text-on-primary" : "bg-surface text-ink-2 hover:bg-soft"}`}>
                  {x === "sms" ? "SMS" : "Email"}
                </button>
              ))}
            </span>
            {audience === "holders" && (
              <Link href="/super-admin/announcements" className="ml-auto inline-flex items-center gap-1 text-sm font-semibold text-ink hover:underline">
                <Megaphone size={14} /> Dashboard notice instead
              </Link>
            )}
          </div>
          {email && <input value={subject} maxLength={120} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" aria-label="Subject" className={inputClass} data-testid="broadcast-subject" />}
          <textarea
            data-testid="broadcast-message"
            value={message}
            onChange={(e) => setMessage(e.target.value.slice(0, email ? 5000 : 300))}
            rows={email ? 5 : 2}
            placeholder={audience === "clients" ? "e.g. Get 10% more data this weekend on any HotspotPro WiFi." : "e.g. New: routers can now copy their login page design. Update from your dashboard."}
            className={inputClass}
          />
          <div className="flex flex-wrap items-center gap-3">
            {link ? (
              <label className="inline-flex items-center gap-2 text-sm text-ink-2">
                <input type="checkbox" checked={addLink} onChange={(e) => setAddLink(e.target.checked)} /> Add the WhatsApp group invite link
              </label>
            ) : audience !== "clients" && (
              <span className="text-xs text-muted">
                No WhatsApp group link for {LABEL[audience].toLowerCase()} yet. Add it in <Link href="/super-admin/settings" className="font-semibold underline">Settings</Link>.
              </span>
            )}
            {email && !data.emailReady && <span className="text-xs text-muted">Email is not set up. <Link href="/super-admin/message-setup" className="font-semibold underline">Set it up</Link></span>}
            {result && <span className="text-sm font-semibold text-ink">{result}</span>}
            <button type="button" data-testid="broadcast-send" disabled={busy || reachable === 0 || (email && !data.emailReady)} onClick={() => void send()} className={`ml-auto inline-flex items-center gap-1.5 ${primaryButton}`}>
              <Send size={14} /> {busy ? "Sending…" : `Send to ${reachable}`}
            </button>
          </div>
        </div>
      </Card>

      <div className="my-4 flex flex-wrap gap-2">
        <div className="relative min-w-[240px] flex-1">
          <Search size={16} className="absolute left-3 top-3 text-faint" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, number, email or business" className={`${inputClass} pl-9`} />
        </div>
        <button type="button" onClick={() => downloadPdf(LABEL[audience], [["Name", "Phone", "Email", "Business", "Details"], ...rows.map((r) => [r.name, r.phone, r.email, r.business, r.extra])], LABEL[audience].toLowerCase().replace(/ /g, "-"))} className={`inline-flex items-center gap-1.5 ${quietButton}`}>
          <Download size={14} /> Download PDF
        </button>
      </div>

      <Card flush>
        <Table head={audience === "clients" ? ["Number", "Email", "Business", "Purchases", "Messages", ""] : ["Name", "Number", "Email", "Business", ""]} empty={rows.length ? undefined : "No one here yet."}>
          {rows.map((r) => (
            <tr key={r.key}>
              {audience === "clients" ? (
                <>
                  <Td className="font-mono font-semibold text-ink">{r.phone}</Td>
                  <Td>{r.email || "—"}</Td>
                  <Td>{r.business}</Td>
                  <Td>{r.extra}</Td>
                  <Td>{r.ok ? <Badge tone="green">Agreed</Badge> : <Badge tone="grey">No</Badge>}</Td>
                </>
              ) : (
                <>
                  <Td className="font-semibold text-ink">{r.name || "—"}</Td>
                  <Td className="font-mono">{r.phone || "—"}</Td>
                  <Td>{r.email || "—"}</Td>
                  <Td>{r.business}</Td>
                </>
              )}
              <Td>
                {intlDigits(r.phone) ? (
                  <a href={`https://wa.me/${intlDigits(r.phone)}${message.trim() ? `?text=${encodeURIComponent(message.trim())}` : ""}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${r.phone}`} className="inline-flex rounded-md border border-line p-1.5 text-ink-2 hover:bg-soft">
                    <MessageCircle size={14} />
                  </a>
                ) : null}
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
