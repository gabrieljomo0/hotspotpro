"use client";

// Invoices: an installer (or any business) makes invoices for their own customers, with their own name and phone numbers.

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Download, Pencil, Plus, Send, Trash2 } from "lucide-react";

import { InvoiceDetails } from "@/components/dashboard/invoices/InvoiceDetails";
import { InvoiceEditor } from "@/components/dashboard/invoices/InvoiceEditor";
import { askConfirm } from "@/components/dashboard/shared/askConfirm";
import { TowerLoading } from "@/components/TowerLoader";
import { dayText } from "@/lib/dates";
import { downloadInvoice, invoiceCash, invoiceText, makeInvoicePdf, type InvoiceProfile, type OwnInvoice } from "@/lib/invoicePdf";

type Data = { profile: InvoiceProfile | null; start: InvoiceProfile | null; invoices: OwnInvoice[]; dialCode: string };
const icon = "inline-flex h-10 items-center gap-1.5 rounded-lg border border-line px-3 text-xs font-bold hover:bg-soft";

function Invoices() {
  const startNew = useSearchParams().get("new") === "1";
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<"list" | "details" | "new" | OwnInvoice>("list");

  useEffect(() => {
    let live = true;
    fetch("/api/business/invoices", { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, d: await r.json().catch(() => ({})) }))
      .then(({ ok, d }) => {
        if (!live) return;
        if (!ok) return setError(d.message ?? "Could not load your invoices.");
        setData(d);
        if (startNew && d.profile) setOpen("new");
      })
      .catch(() => { if (live) setError("Could not reach the server."); });
    return () => { live = false; };
  }, [startNew]);

  if (error && !data) return <p className="rounded-xl border border-line bg-surface p-6 text-sm text-muted">{error}</p>;
  if (!data) return <TowerLoading className="py-12" />;
  const { profile, invoices } = data;

  async function send(inv: OwnInvoice) {
    if (!profile) return;
    // On a phone: the PDF itself, to WhatsApp or anything else. On a computer: the invoice in words on WhatsApp.
    if (window.matchMedia("(pointer: coarse)").matches) {
      const file = new File([await makeInvoicePdf(inv, profile)], `${inv.number}.pdf`, { type: "application/pdf" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: `Invoice ${inv.number}` }).catch(() => undefined);
        return;
      }
    }
    const d = inv.phone.replace(/[^0-9]/g, "");
    const to = d.startsWith("0") ? data!.dialCode + d.slice(1) : d;
    window.open(`https://wa.me/${to}?text=${encodeURIComponent(invoiceText(inv, profile))}`, "_blank", "noopener");
  }

  async function remove(inv: OwnInvoice) {
    if (!(await askConfirm(`Delete invoice ${inv.number} for ${inv.customer}? This cannot be undone.`, "Delete"))) return;
    setError("");
    const r = await fetch(`/api/business/invoices?id=${encodeURIComponent(inv.id)}`, { method: "DELETE" }).catch(() => null);
    if (r?.ok) setData((d) => d && { ...d, invoices: d.invoices.filter((i) => i.id !== inv.id) });
    else setError("Could not delete it. Try again.");
  }

  if (!profile || open === "details") {
    return (
      <InvoiceDetails
        start={(profile ?? data.start)!}
        first={!profile}
        onCancel={() => setOpen("list")}
        onSaved={(p) => { setData({ ...data, profile: p }); setOpen(profile ? "list" : "new"); }}
      />
    );
  }
  if (open !== "list") {
    return (
      <InvoiceEditor
        invoice={open === "new" ? null : open}
        profile={profile}
        onCancel={() => setOpen("list")}
        onSaved={(i) => { setData({ ...data, invoices: [i, ...invoices.filter((x) => x.id !== i.id)] }); setOpen("list"); }}
      />
    );
  }
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-5">
        <div className="min-w-0">
          <p className="break-words font-bold" data-testid="invoice-business">{profile.business}</p>
          <p className="text-sm text-muted">{profile.phones.join(" / ")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setOpen("details")} data-testid="invoice-details-edit" className="h-11 rounded-xl border border-line px-4 text-sm font-bold hover:bg-soft">Edit details</button>
          <button type="button" onClick={() => setOpen("new")} data-testid="invoice-new" className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-on-primary hover:bg-primary-hover"><Plus size={16} /> Create invoice</button>
        </div>
      </div>
      {error && <p role="alert" className="mb-4 text-sm font-semibold text-[#b91c1c]">{error}</p>}
      <div className="rounded-2xl border border-line bg-surface">
        {invoices.length === 0 ? (
          <p className="p-10 text-center text-sm text-muted">No invoices yet.</p>
        ) : (
          <ul className="divide-y divide-line-soft">
            {invoices.map((i) => (
              <li key={i.id} data-testid="invoice" className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="break-words font-bold">{i.customer}</p>
                  <p className="text-xs text-muted">{i.number} · {dayText(i.date)}</p>
                </div>
                <p className="font-bold tabular-nums">{invoiceCash(i.total, profile.currency)}</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => void downloadInvoice(i, profile)} className={icon} data-testid="invoice-pdf"><Download size={14} /> PDF</button>
                  <button type="button" onClick={() => void send(i)} className={icon} data-testid="invoice-send"><Send size={14} /> Send</button>
                  <button type="button" onClick={() => setOpen(i)} className={icon} data-testid="invoice-edit"><Pencil size={14} /> Edit</button>
                  <button type="button" onClick={() => void remove(i)} aria-label={`Delete ${i.number}`} className={`${icon} text-red-600`} data-testid="invoice-delete"><Trash2 size={14} /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

export default function InvoicesPage() {
  return (
    <section className="w-full">
      <h2 className="mb-5 text-3xl font-bold tracking-tight md:text-4xl">Invoices</h2>
      <Suspense><Invoices /></Suspense>
    </section>
  );
}
