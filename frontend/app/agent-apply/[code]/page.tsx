"use client";

import { useEffect, useState, type FormEvent } from "react";
import { PasswordInput } from "@/components/shared/PasswordInput";
import { useParams } from "next/navigation";
import { TowerLoading } from "@/components/TowerLoader";

type Info = { name: string; phone: string; email: string; business: string };

/** Read a picked photo, shrunk so it uploads quickly on mobile data. */
function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the photo."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("That file is not a photo."));
      img.onload = () => {
        const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function PhotoField({ label, value, onChange, selfie }: { label: string; value: string; onChange: (v: string) => void; selfie?: boolean }) {
  const [err, setErr] = useState("");
  return (
    <label className="block text-sm text-ink-2">
      {label}
      <div className="mt-1 flex items-center gap-3 rounded-xl border border-dashed border-line-strong p-3">
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="" className="h-14 w-14 rounded-lg object-cover" />
        ) : (
          <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-[#f5f5f5] text-xs text-faint">Photo</span>
        )}
        <input
          type="file"
          accept="image/*"
          capture={selfie ? "user" : "environment"}
          className="text-xs"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setErr("");
            try {
              onChange(await readImage(file));
            } catch (x) {
              setErr(x instanceof Error ? x.message : "Could not read the photo.");
            }
          }}
        />
      </div>
      {err && <span className="mt-1 block text-xs text-red-600">{err}</span>}
    </label>
  );
}

export default function AgentApplyFinishPage() {
  const { code } = useParams<{ code: string }>();
  const [info, setInfo] = useState<Info | null>(null);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState({ username: "", password: "", whatsapp: "", location: "" });
  const [photos, setPhotos] = useState({ idFront: "", idBack: "", face: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    fetch(`/api/agent-apply/${encodeURIComponent(code)}`)
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(body.message || "This link has expired or was already used.");
        setInfo(body as Info);
        setForm((f) => ({ ...f, whatsapp: (body as Info).phone || "" }));
      })
      .catch((e) => setLoadError(e instanceof Error ? e.message : "This link does not work."));
  }, [code]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!photos.idFront || !photos.idBack) return setError("Add photos of the front and back of your ID card.");
    if (!photos.face) return setError("Add a selfie.");
    setBusy(true);
    try {
      const r = await fetch(`/api/agent-apply/${encodeURIComponent(code)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, idFrontImage: photos.idFront, idBackImage: photos.idBack, faceCaptureImage: photos.face }),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) setError(body.message || "Could not send. Try again.");
      else setDone(true);
    } catch {
      setError("Could not reach the service. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const input = "mt-1 w-full rounded-xl border border-line-strong px-3 py-2.5 text-sm outline-none focus:border-focus";
  return (
    <main className="min-h-screen bg-soft-2 px-4 py-10">
      <div className="mx-auto max-w-md rounded-2xl border border-[#e5e5e5] bg-surface p-6">
        {loadError ? (
          <>
            <h1 className="text-xl font-black text-ink">Link not valid</h1>
            <p className="mt-2 text-sm text-muted">{loadError}</p>
          </>
        ) : !info ? (
          <TowerLoading />
        ) : done ? (
          <div data-testid="agent-apply-done">
            <h1 className="text-xl font-black text-ink">Application sent</h1>
            <p className="mt-2 text-sm text-muted">
              {info.business} will check your details. Once you are approved, sign in as an agent with your phone number and the password you chose.
            </p>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4" data-testid="agent-apply-finish">
            <div>
              <h1 className="text-xl font-black text-ink">Finish your agent application</h1>
              <p className="mt-1 text-sm text-muted">
                {info.name} · {info.phone} · {info.business}
              </p>
            </div>
            <label className="block text-sm text-ink-2">
              Username
              <input required minLength={3} value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} autoComplete="username" className={input} />
            </label>
            <label className="block text-sm text-ink-2">
              Password
              <PasswordInput required minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" className={input} />
            </label>
            <label className="block text-sm text-ink-2">
              WhatsApp number
              <input type="tel" value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} className={input} />
            </label>
            <label className="block text-sm text-ink-2">
              Town or area
              <input required value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className={input} />
            </label>
            <PhotoField label="ID card — front" value={photos.idFront} onChange={(v) => setPhotos((p) => ({ ...p, idFront: v }))} />
            <PhotoField label="ID card — back" value={photos.idBack} onChange={(v) => setPhotos((p) => ({ ...p, idBack: v }))} />
            <PhotoField label="Selfie" selfie value={photos.face} onChange={(v) => setPhotos((p) => ({ ...p, face: v }))} />
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <button type="submit" disabled={busy} className="w-full rounded-xl bg-primary py-3 text-sm font-bold text-on-primary disabled:opacity-50">
              {busy ? "Sending…" : "Send application"}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
