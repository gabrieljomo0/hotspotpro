"use client";

// Certified Installers: business owners find an approved installer near them. Installers register a
// HotspotPro account and apply from Client Sites → Certified installer; the super admin approves them.

import Link from "next/link";
import { ArrowLeft, Wifi } from "lucide-react";

import { TowerLoading } from "@/components/TowerLoader";
import { APPLY_PATH, InstallerFinder, REGISTER_HREF, useInstallers } from "./InstallerFinder";

export function Installers() {
  const list = useInstallers();

  return (
    <main className="min-h-screen bg-surface text-ink">
      <header className="border-b border-line">
        <div className="mx-auto flex h-20 max-w-[1300px] items-center gap-4 px-5 lg:px-8">
          <Link href="/" className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-on-primary"><Wifi className="h-6 w-6" /></span>
            <span>
              <span className="block text-xl font-bold leading-none">HotspotPro</span>
              <span className="mt-1 block text-xs text-muted">Certified Installers</span>
            </span>
          </Link>
          <Link href="/" className="ml-auto flex items-center gap-2 text-sm font-medium text-muted hover:underline"><ArrowLeft size={16} /> Back to home</Link>
        </div>
      </header>

      <section className="bg-soft py-14">
        <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
          <p className="font-bold uppercase tracking-widest text-muted">Certified Installers</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-black leading-tight md:text-5xl">Get your hotspot set up by a pro</h1>
          <p className="mt-4 max-w-2xl text-lg leading-8 text-muted">
            Our certified installers set up MikroTik and Ruijie routers, access points and HotspotPro billing. Find one near you.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#find" className="rounded-lg bg-primary px-6 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover">Find an installer</a>
            <a href="#apply" className="rounded-lg border border-line-strong bg-surface px-6 py-3 text-sm font-semibold hover:bg-soft">Register as an installer</a>
          </div>
        </div>
      </section>

      {!list ? (
        <div className="py-16"><TowerLoading label="Loading" /></div>
      ) : (
        <>
          <section id="find" className="scroll-mt-6 py-14">
            <div className="mx-auto max-w-[1300px] px-5 lg:px-8">
              <h2 className="text-3xl font-black">Find an installer</h2>
              {list.length ? <InstallerFinder list={list} /> : <p className="mt-6 rounded-lg border border-dashed border-line-strong p-8 text-center text-muted">Certified installers will be listed here soon.</p>}
            </div>
          </section>

          <section id="apply" className="scroll-mt-6 border-t border-line bg-soft py-14">
            <div className="mx-auto flex max-w-[1300px] flex-col items-start justify-between gap-6 px-5 md:flex-row md:items-center lg:px-8">
              <div>
                <h2 className="text-3xl font-black">Are you an installer?</h2>
                <p className="mt-3 max-w-2xl leading-7 text-muted">
                  Register a free HotspotPro account, then apply. Once our team approves you, business owners near you can find and call you, and you can build WiFi businesses for clients and hand them over.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link href={REGISTER_HREF} className="rounded-lg bg-primary px-6 py-3 text-sm font-bold text-on-primary hover:bg-primary-hover" data-testid="installer-register">Register as an installer</Link>
                <Link href={`/login?next=${encodeURIComponent(APPLY_PATH)}`} className="rounded-lg border border-line-strong bg-surface px-6 py-3 text-sm font-semibold hover:bg-soft">I have an account</Link>
              </div>
            </div>
          </section>
        </>
      )}
    </main>
  );
}
