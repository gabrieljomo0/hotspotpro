"use client";

// The brand of a shop item, picked from a list: the makers we know and every brand already in the shop. "Another brand" lets you type one.

import { useState } from "react";
import { inputClass } from "../ui";

const KNOWN = [
  "MikroTik", "Ubiquiti", "TP-Link", "Tenda", "Cudy", "Ruijie Reyee", "Grandstream", "Starlink", "Cisco", "Huawei", "D-Link", "Netgear", "Mercusys",
  "Hikvision", "EZVIZ", "Dahua", "Imou", "Uniview", "Tiandy", "Leviton", "Molex", "CommScope", "Panduit", "Legrand", "APC", "Mercury", "Bluegate",
];
const OTHER = "+";

export function BrandSelect({ value, used, onChange }: { value: string; used: string[]; onChange: (v: string) => void }) {
  const all = [...new Map([...used, ...KNOWN].map((b) => [b.toLowerCase(), b])).values()].sort((a, b) => a.localeCompare(b));
  const [typing, setTyping] = useState(!!value && !all.includes(value));
  return (
    <div className="text-sm font-semibold">
      <label>Brand
        <select className={`${inputClass} mt-1`} value={typing ? OTHER : value} data-testid="shop-form-brand" onChange={(e) => { const v = e.target.value; setTyping(v === OTHER); onChange(v === OTHER ? "" : v); }}>
          <option value="">No brand</option>
          {all.map((b) => <option key={b} value={b}>{b}</option>)}
          <option value={OTHER}>Another brand…</option>
        </select>
      </label>
      {typing && <input aria-label="Type the brand" className={`${inputClass} mt-2`} value={value} onChange={(e) => onChange(e.target.value)} maxLength={40} placeholder="Type the brand" data-testid="shop-form-brand-other" />}
    </div>
  );
}
