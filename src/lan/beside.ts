/** Samples that are compared, of a fourth of the rate. Two thirds of a second at 48 kHz. */
const N = 8192;
export const LONG = N * 4;
/** How much later than by air a voice comes over the network, in seconds. What is sooner was played here before the microphone heard it, and what is later has gone there and back. */
const SOON = 0.03;
const LATE = 0.28;
/** How far the best match has to stand out from chance. */
const SURE = 8;
/** What the last call found: how much later it came, in seconds, and how far the match stood out. */
export const match = { late: 0, sharp: 0 };

const cos = new Float32Array(N / 2);
const sin = new Float32Array(N / 2);
const a = new Float32Array(N);
const b = new Float32Array(N);

/** The spectrum of a + ib, in its place. */
function spectrum(): void {
  if (!cos[0]) for (let i = 0; i < N / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / N); sin[i] = -Math.sin((2 * Math.PI * i) / N); }
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = a[i]; a[i] = a[j]; a[j] = t; t = b[i]; b[i] = b[j]; b[j] = t; }
  }
  for (let size = 2; size <= N; size *= 2) {
    const half = size / 2, step = N / size;
    for (let from = 0; from < N; from += size) for (let i = 0; i < half; i++) {
      const c = cos[i * step], s = sin[i * step], p = from + i, q = p + half;
      const x = a[q] * c - b[q] * s, y = a[q] * s + b[q] * c;
      a[q] = a[p] - x; b[q] = b[p] - y;
      a[p] += x; b[p] += y;
    }
  }
}

/**
 * Whether the microphone here heard what has just come in from another device, before it came: then
 * that player is in the same room. `mic` is taken `held` seconds late, and both have `LONG` samples up
 * to the same moment. `match` says more. Two different
 * voices seem to match now and then, but not several times with the same delay. Null while that player is quiet.
 */
export function beside(mic: Float32Array, far: Float32Array, rate: number, held: number): boolean | null {
  let loudMic = 0, loudFar = 0;
  for (let i = 0; i < N; i++) {
    const k = i * 4, soft = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
    const x = (mic[k] + mic[k + 1] + mic[k + 2] + mic[k + 3]) / 4, y = (far[k] + far[k + 1] + far[k + 2] + far[k + 3]) / 4;
    loudMic += x * x; loudFar += y * y;
    a[i] = x * soft; b[i] = y * soft;
  }
  if (loudFar / N < 1e-5) return null;
  if (loudMic / N < 1e-9) return false;
  spectrum();
  // Both spectra at once. Of each tone only how far it is shifted counts, not how loud it is.
  const hz = rate / 4 / N, low = Math.ceil(200 / hz), high = Math.min(N / 2 - 1, Math.floor(4000 / hz));
  for (let i = low; i <= high; i++) {
    const j = N - i;
    const mr = a[i] + a[j], mi = b[i] - b[j], fr = b[i] + b[j], fi = a[j] - a[i];
    const re = mr * fr + mi * fi, im = mi * fr - mr * fi, size = Math.sqrt(re * re + im * im) || 1;
    a[i] = a[j] = re / size;
    b[i] = im / size; b[j] = -b[i];
  }
  for (let i = 0; i < low; i++) { a[i] = b[i] = 0; if (i) a[N - i] = b[N - i] = 0; }
  for (let i = high + 1; i < N - high; i++) a[i] = b[i] = 0;
  spectrum();
  let sum = 0, top = 0, at = 0;
  for (let i = 0; i < N; i++) sum += a[i] * a[i];
  const from = Math.round(((SOON - held) * rate) / 4), to = Math.round(((LATE - held) * rate) / 4);
  for (let i = from; i <= to; i++) { const v = Math.abs(a[(i + N) % N]); if (v > top) { top = v; at = i; } }
  match.late = (at * 4) / rate + held;
  match.sharp = sum ? top / Math.sqrt(sum / N) : 0;
  return match.sharp > SURE;
}
