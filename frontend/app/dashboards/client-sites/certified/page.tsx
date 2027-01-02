"use client";

// Where the public Certified Installers page sends people to apply.

import { InstallerRequest } from "@/components/client-sites/InstallerRequest";

export default function CertifiedInstallerPage() {
  return (
    <section className="w-full max-w-4xl">
      <h1 className="mb-4 text-3xl font-black text-ink md:text-4xl">Installer access</h1>
      <div className="rounded-2xl border border-line bg-surface p-5"><InstallerRequest /></div>
    </section>
  );
}
