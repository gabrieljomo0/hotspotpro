// QR codes for printed vouchers: text in, black and white squares out. Medium error correction, so a code still scans
// with about a seventh of it rubbed off. Up to 106 bytes (QR versions 1 to 6), which is more than a voucher needs.

/** For versions 1 to 6: all codewords of one block, how many of them are for correction, and the number of blocks. */
const BLOCKS = [[26, 10, 1], [44, 16, 1], [70, 26, 1], [50, 18, 2], [67, 24, 2], [43, 16, 4]];

const EXP: number[] = [], LOG: number[] = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x = (x << 1) ^ (x & 128 ? 0x11d : 0); }
const mul = (a: number, b: number) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

/** The correction codewords of one block (Reed-Solomon). */
function correction(data: number[], count: number) {
  let gen = [1];
  for (let i = 0; i < count; i++) {
    const next = [...gen, 0];
    gen.forEach((g, j) => { next[j + 1] ^= mul(g, EXP[i]); });
    gen = next;
  }
  const rest = [...data, ...Array<number>(count).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const lead = rest[i];
    if (lead) gen.forEach((g, j) => { rest[i + j] ^= mul(g, lead); });
  }
  return rest.slice(data.length);
}

const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (_, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** How hard a pattern is to scan; the mask with the lowest is used. */
function penalty(m: boolean[][]) {
  const n = m.length;
  let score = 0, dark = 0;
  for (const at of [(i: number, j: number) => m[i][j], (i: number, j: number) => m[j][i]]) {
    for (let i = 0; i < n; i++) {
      let run = 0, line = "";
      for (let j = 0; j < n; j++) {
        run = j && at(i, j) === at(i, j - 1) ? run + 1 : 1;
        if (run === 5) score += 3;
        else if (run > 5) score += 1;
        line += at(i, j) ? "1" : "0";
      }
      for (let j = 0; j + 11 <= n; j++) if (["10111010000", "00001011101"].includes(line.slice(j, j + 11))) score += 40;
    }
  }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (m[r][c]) dark++;
    if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) score += 3;
  }
  return score + Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
}

/** The squares of the QR code, true = black. Null when the text is too long. */
export function qrSquares(text: string, onlyMask?: number): boolean[][] | null {
  const bytes = [...new TextEncoder().encode(text)];
  const v = BLOCKS.findIndex(([all, ec, blocks]) => bytes.length + 2 <= (all - ec) * blocks);
  if (v < 0) return null;
  const [all, ec, blocks] = BLOCKS[v];
  const room = (all - ec) * blocks, size = v * 4 + 21;

  // "Bytes follow", how many, the bytes, the end, then filling.
  let bits = "0100" + bytes.length.toString(2).padStart(8, "0") + bytes.map((b) => b.toString(2).padStart(8, "0")).join("");
  bits += "0000".slice(0, room * 8 - bits.length);
  bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, "0");
  const data = bits.match(/.{8}/g)!.map((b) => parseInt(b, 2));
  for (let i = 0; data.length < room; i++) data.push(i % 2 ? 0x11 : 0xec);
  const parts = Array.from({ length: blocks }, (_, b) => data.slice(b * (all - ec), (b + 1) * (all - ec)));
  const ecs = parts.map((p) => correction(p, ec));
  const stream: number[] = [];
  for (let i = 0; i < all - ec; i++) for (const p of parts) stream.push(p[i]);
  for (let i = 0; i < ec; i++) for (const p of ecs) stream.push(p[i]);

  // The fixed parts: three corners, the timing lines, the small square, and the places of the format.
  const m: (boolean | null)[][] = Array.from({ length: size }, () => Array<boolean | null>(size).fill(null));
  const square = (row: number, col: number, half: number) => {
    for (let r = -half; r <= half; r++) for (let c = -half; c <= half; c++) {
      const y = row + r, x = col + c, ring = Math.max(Math.abs(r), Math.abs(c));
      if (y >= 0 && x >= 0 && y < size && x < size) m[y][x] = half === 2 ? ring !== 1 : ring !== 2 && ring !== 4;
    }
  };
  for (let i = 0; i < size; i++) { m[6][i] = i % 2 === 0; m[i][6] = i % 2 === 0; }
  square(3, 3, 4); square(3, size - 4, 4); square(size - 4, 3, 4);
  if (v) square(size - 7, size - 7, 2);
  const format: [number, number][][] = [
    [[0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [7, 8], [8, 8], [8, 7], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0]],
    Array.from({ length: 15 }, (_, i) => (i < 8 ? [8, size - 1 - i] : [size - 15 + i, 8]) as [number, number]),
  ];
  for (const [r, c] of format.flat()) m[r][c] = false;
  m[size - 8][8] = true;

  // The data goes up and down in columns of two, from the right.
  const free: [number, number][] = [];
  for (let right = size - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right--;
    for (let i = 0; i < size; i++) for (const c of [right, right - 1]) {
      const r = up ? size - 1 - i : i;
      if (m[r][c] === null) free.push([r, c]);
    }
  }
  let best: boolean[][] | null = null, low = Infinity;
  MASKS.forEach((mask, k) => {
    if (onlyMask !== undefined && k !== onlyMask) return;
    const out = m.map((row) => row.map((on) => on === true));
    free.forEach(([r, c], i) => { out[r][c] = (((stream[i >> 3] ?? 0) >> (7 - (i & 7))) & 1) === 1 !== mask(r, c); });
    let rem = k; // medium correction is 00
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    const word = ((k << 10) | rem) ^ 0x5412;
    for (const places of format) places.forEach(([r, c], i) => { out[r][c] = ((word >> i) & 1) === 1; });
    out[size - 8][8] = true;
    const score = penalty(out);
    if (score < low) { low = score; best = out; }
  });
  return best;
}
