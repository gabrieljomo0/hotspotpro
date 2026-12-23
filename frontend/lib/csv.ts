// Spreadsheet downloads, the same everywhere: any spreadsheet app opens them with ₵ and accents right.

/** One cell. Names are typed by strangers, so one that looks like a formula is kept as text; plain numbers stay numbers. */
export const csvCell = (v: unknown) => {
  const s = String(v ?? "");
  const formula = /^[=@\t\r]/.test(s) || (/^[+-]/.test(s) && !/^[+-]?\d+(\.\d+)?$/.test(s));
  return `"${(formula ? `'${s}` : s).replace(/"/g, '""')}"`;
};

/** Save rows (the first one is the headings) as a spreadsheet file. */
export function saveCsv(filename: string, rows: unknown[][]) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([`\uFEFF${rows.map((r) => r.map(csvCell).join(",")).join("\r\n")}`], { type: "text/csv;charset=utf-8;" }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
