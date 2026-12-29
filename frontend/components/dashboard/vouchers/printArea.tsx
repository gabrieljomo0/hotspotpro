"use client";

// Printing one part of the site: that part goes straight under <body>, and while printing nothing else is on the paper.
// The same pages can also be saved as a PDF without the print window: each is drawn as it looks and put on its own page.

import type { ReactNode } from "react";
import { picturesPdf, savePdf } from "@/lib/pdf";

export const SHEET_ID = "voucher-print-sheet";
export const A4_CSS = "@page { size: A4; margin: 6mm; }";
/** A4 with 6 mm margins: 198 × 285 mm to print on. */
export const A4_W = 198;
export const A4_H = 285;

export type PageSize = { width: number; height: number; marginX: number; marginY: number };
export const A4_PAGE: PageSize = { width: 210, height: 297, marginX: 6, marginY: 6 };

export function PrintArea({ pageCss = A4_CSS, children }: { pageCss?: string; children: ReactNode }) {
  return (
    <>
      <style>{`
        @media screen {
          .voucher-slip + .voucher-slip { border-top: 1px dashed #bbb; }
          /* In the preview every page is a sheet of paper of its own, with its white margins. */
          .paper-sheets { padding: 6mm; }
          .paper-sheets .voucher-page { min-height: ${A4_H}mm; margin-bottom: 20mm !important; background: #fff; box-shadow: 0 0 0 6mm #fff, 0 0 0 calc(6mm + 1px) #ccc, 0 2mm 5mm 6mm rgb(0 0 0 / 0.15); }
          .paper-sheets > :last-child > :last-child .voucher-page:last-child, .paper-sheets > :last-child > .voucher-page:last-child { margin-bottom: 0 !important; }
        }
        @media print {
          body > *:not(#${SHEET_ID}) { display: none !important; }
          ${pageCss}
        }
      `}</style>
      {/* What actually prints. */}
      <div id={SHEET_ID} data-testid="print-area" className="hidden bg-white print:block">{children}</div>
    </>
  );
}

const MM = 96 / 25.4;
/** Drawn at 2.4 times its size, about 230 dots an inch: small codes stay sharp. */
const SHARP = 2.4;
const RESET = "*{box-sizing:border-box;margin:0;padding:0;border:0 solid}b,strong{font-weight:700}table{border-collapse:collapse}";

async function draw(node: HTMLElement, page: PageSize) {
  const w = Math.round(page.width * MM), h = Math.round(page.height * MM);
  const copy = node.cloneNode(true) as HTMLElement;
  copy.style.marginBottom = "0";
  copy.style.borderTop = "0";
  const inside = new XMLSerializer().serializeToString(copy);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * SHARP}" height="${h * SHARP}" viewBox="0 0 ${w} ${h}"><foreignObject width="${w}" height="${h}"><div xmlns="http://www.w3.org/1999/xhtml" style="width:${w}px;height:${h}px;overflow:hidden;padding:${page.marginY}mm ${page.marginX}mm;background:#fff;color:#111;font:16px/1.5 Arial,Helvetica,sans-serif;box-sizing:border-box"><style>${RESET}</style>${inside}</div></foreignObject></svg>`;
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * SHARP);
  canvas.height = Math.round(h * SHARP);
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { data: atob(canvas.toDataURL("image/jpeg", 0.88).split(",")[1]!), width: canvas.width, height: canvas.height, w: (page.width * 72) / 25.4, h: (page.height * 72) / 25.4 };
}

export const fileName = (name: string) => name.replace(/[\\/:*?"<>|]/g, "-").trim() || "vouchers";

/** Saves what is in the print area as a PDF. False when this browser cannot draw it: the print window can still save one. */
export async function savePrintArea(name: string, page: PageSize, onPage?: (done: number, of: number) => void): Promise<boolean> {
  const nodes = [...document.querySelectorAll<HTMLElement>(`#${SHEET_ID} .voucher-page, #${SHEET_ID} .voucher-slip`)];
  if (!nodes.length) return false;
  try {
    const pages = [];
    for (const [i, node] of nodes.entries()) {
      onPage?.(i + 1, nodes.length);
      pages.push(await draw(node, page));
      await new Promise((r) => setTimeout(r, 0)); // the screen stays alive in between
    }
    savePdf(picturesPdf(pages), fileName(name));
    return true;
  } catch {
    return false;
  }
}
