// A QR code for a link, so that a phone gets into a room without typing. Bytes only, error
// correction M, versions 1 to 10, which is up to 213 bytes. After ISO/IEC 18004.

/** Codewords for error correction in each block, and [blocks, data codewords in each] by version. */
const EC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const BLOCKS: [number, number][][] = [[[1, 16]], [[1, 28]], [[1, 44]], [[2, 32]], [[2, 43]], [[4, 27]], [[4, 31]], [[2, 38], [2, 39]], [[3, 36], [2, 37]], [[4, 43], [1, 44]]];
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function correction(data: number[], n: number): number[] {
  let gen = [1];
  for (let i = 0; i < n; i++) { const next = [...gen, 0]; gen.forEach((g, j) => { next[j + 1] ^= mul(g, EXP[i]); }); gen = next; }
  const rest = [...data, ...new Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const f = rest[i]; if (f) for (let j = 1; j <= n; j++) rest[i + j] ^= mul(gen[j], f); }
  return rest.slice(data.length);
}
const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (_, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** Rows of dark (true) and light cells, without the light edge of four cells that it needs around it. */
export function qr(text: string): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)];
  const room = (v: number) => BLOCKS[v - 1].reduce((n, [k, d]) => n + k * d, 0);
  let v = 1;
  while (v <= 10 && 4 + (v > 9 ? 16 : 8) + bytes.length * 8 > room(v) * 8) v++;
  if (v > 10) throw new Error('too long for a QR code');

  const bits: number[] = [];
  const put = (x: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push((x >> i) & 1); };
  put(4, 4); put(bytes.length, v > 9 ? 16 : 8);
  for (const b of bytes) put(b, 8);
  const all = room(v) * 8;
  put(0, Math.min(4, all - bits.length));
  while (bits.length % 8) bits.push(0);
  for (let p = 0xec; bits.length < all; p ^= 0xec ^ 0x11) put(p, 8);
  const words = Array.from({ length: all / 8 }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((n, b) => n * 2 + b, 0));

  const parts: number[][] = [];
  let from = 0;
  for (const [k, d] of BLOCKS[v - 1]) for (let i = 0; i < k; i++) { parts.push(words.slice(from, from + d)); from += d; }
  const checks = parts.map((p) => correction(p, EC[v - 1]));
  const stream: number[] = [];
  for (const list of [parts, checks]) for (let i = 0; i < Math.max(...list.map((p) => p.length)); i++) for (const p of list) if (i < p.length) stream.push(p[i]);

  const size = 17 + 4 * v;
  const dark: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
  const fixed: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (r: number, c: number, on: boolean) => { if (r >= 0 && c >= 0 && r < size && c < size) { dark[r][c] = on; fixed[r][c] = true; } };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [r, c] of [[3, 3], [3, size - 4], [size - 4, 3]]) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.max(Math.abs(x), Math.abs(y)); set(r + y, c + x, d !== 2 && d !== 4); }
  const at = ALIGN[v - 1];
  const last = at.length - 1;
  at.forEach((r, i) => at.forEach((c, j) => {
    if ((!i && !j) || (!i && j === last) || (i === last && !j)) return;
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(r + y, c + x, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  }));
  const format = (mask: number) => {
    let e = mask; // Level M is 00.
    for (let i = 0; i < 10; i++) e = (e << 1) ^ ((e >> 9) * 0x537);
    const f = ((mask << 10) | e) ^ 0x5412;
    const bit = (i: number) => ((f >> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(i, 8, bit(i));
    set(7, 8, bit(6)); set(8, 8, bit(7)); set(8, 7, bit(8));
    for (let i = 9; i < 15; i++) set(8, 14 - i, bit(i));
    for (let i = 0; i < 8; i++) set(8, size - 1 - i, bit(i));
    for (let i = 8; i < 15; i++) set(size - 15 + i, 8, bit(i));
    set(size - 8, 8, true);
  };
  format(0);
  if (v > 6) {
    let e = v;
    for (let i = 0; i < 12; i++) e = (e << 1) ^ ((e >> 11) * 0x1f25);
    const f = (v << 12) | e;
    for (let i = 0; i < 18; i++) { const [a, b] = [size - 11 + (i % 3), Math.floor(i / 3)]; set(b, a, ((f >> i) & 1) === 1); set(a, b, ((f >> i) & 1) === 1); }
  }
  let n = 0;
  for (let c = size - 1; c > 0; c -= 2) {
    if (c === 6) c = 5;
    for (let i = 0; i < size; i++) for (const x of [c, c - 1]) {
      const r = ((c + 1) & 2) === 0 ? size - 1 - i : i;
      if (!fixed[r][x]) { dark[r][x] = n < stream.length * 8 && ((stream[n >> 3] >> (7 - (n & 7))) & 1) === 1; n++; }
    }
  }
  const flip = (m: number) => { for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (!fixed[r][c] && MASKS[m](r, c)) dark[r][c] = !dark[r][c]; };
  let best = 0, least = Infinity;
  for (let m = 0; m < 8; m++) { flip(m); format(m); const p = ugly(dark); if (p < least) { least = p; best = m; } flip(m); }
  flip(best); format(best);
  return dark;
}

/** How hard a pattern is to read, by the rules of the standard. */
function ugly(d: boolean[][]): number {
  const n = d.length;
  let p = 0, on = 0;
  for (const get of [(a: number, b: number) => d[a][b], (a: number, b: number) => d[b][a]]) for (let a = 0; a < n; a++) {
    let run = 0, line = '';
    for (let b = 0; b < n; b++) {
      run = b && get(a, b) === get(a, b - 1) ? run + 1 : 1;
      if (run === 5) p += 3; else if (run > 5) p++;
      line += get(a, b) ? '1' : '0';
    }
    for (const q of ['10111010000', '00001011101']) for (let i = line.indexOf(q); i >= 0; i = line.indexOf(q, i + 1)) p += 40;
  }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (d[r][c]) on++;
    if (r && c && d[r][c] === d[r - 1][c] && d[r][c] === d[r][c - 1] && d[r][c] === d[r - 1][c - 1]) p += 3;
  }
  return p + Math.floor(Math.abs((on * 20) / (n * n) - 10)) * 10;
}
