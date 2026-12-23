// Secure random numbers: a voucher code or password must not be guessable from the ones before it.

export function randomInt(max: number): number {
  const limit = Math.floor(0x100000000 / max) * max;
  const box = new Uint32Array(1);
  do crypto.getRandomValues(box);
  while (box[0] >= limit);
  return box[0] % max;
}

export function randomText(alphabet: string, length: number): string {
  let out = "";
  for (let i = 0; i < length; i += 1) out += alphabet[randomInt(alphabet.length)];
  return out;
}

/** `count` different texts from `make`, none of them in `taken` (small letters). Null when there are too few left. */
export function uniqueTexts(count: number, taken: Set<string>, make: () => string): string[] | null {
  const out: string[] = [];
  const used = new Set(taken);
  for (let tries = 0; out.length < count; tries += 1) {
    if (tries > count * 20 + 500) return null;
    const text = make();
    if (used.has(text.toLowerCase())) continue;
    used.add(text.toLowerCase());
    out.push(text);
  }
  return out;
}
