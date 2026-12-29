import { words } from './words';

const TAU = Math.PI * 2;

/** Something that flies about for a moment and changes nothing: dust, a flash, a number. */
export interface Bit<K extends string> {
  kind: K;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds left, and how many there were. */
  t: number;
  of: number;
  r: number;
  color: string;
  a?: number;
  /** How much faster it falls each second. */
  fall?: number;
  /** How much slower it gets each second, 1 being all of its speed. */
  drag?: number;
  /** How far it is turned, and how much more each second. */
  turn?: number;
  spin?: number;
  word?: string;
  /** For words that a game draws itself. */
  font?: string;
  edge?: string;
  /** What an `act` draws, with `k` going from 0 to 1. */
  act?: Act;
}
export type Act = (g: CanvasRenderingContext2D, k: number) => void;
/** Draws one kind of bit. `u` goes from 1 to 0 while it lasts. */
export type BitArt<K extends string> = (g: CanvasRenderingContext2D, b: Bit<K>, u: number) => void;
export type BasicBit = 'dot' | 'ring' | 'star' | 'line' | 'word' | 'act';

export function star(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, turn: number, ink: string, edge = 4): void {
  g.beginPath();
  for (let i = 0; i < 16; i++) { const a = turn + (i / 16) * TAU; const d = i % 2 ? r * 0.5 : r; g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); }
  g.closePath();
  g.lineJoin = 'round'; g.lineWidth = edge; g.strokeStyle = ink; g.stroke(); g.fillStyle = color; g.fill();
}

/**
 * All the bits of a game. A few kinds are here already, a game brings its own as `more`.
 * They use `Math.random`, so the rules must never look at them.
 */
export class Bits<K extends string = never> {
  private list: Bit<K | BasicBit>[] = [];
  private art: Record<string, BitArt<K | BasicBit>>;

  /** `ink` is the colour of edges. Past `most` at once, new ones are left out. */
  constructor(ink: string, more: Record<K, BitArt<K | BasicBit>> = {} as never, private most = 260) {
    this.art = {
      dot: (g, b, u) => { g.fillStyle = b.color; g.beginPath(); g.arc(b.x, b.y, b.r * u, 0, TAU); g.fill(); },
      ring: (g, b, u) => { g.beginPath(); g.arc(b.x, b.y, b.r * (1 - u * u * 0.7), 0, TAU); g.lineWidth = 14 * u + 5; g.strokeStyle = ink; g.stroke(); g.lineWidth = 11 * u; g.strokeStyle = b.color; g.stroke(); },
      star: (g, b, u) => { star(g, b.x, b.y, b.r * (1.15 - u * 0.4), b.color, b.a ?? 0, ink, 7); star(g, b.x, b.y, b.r * 0.5, '#ffffff', b.a ?? 0, ink, 0.1); },
      line: (g, b, u) => { g.strokeStyle = b.color; g.lineWidth = b.r * u; g.lineCap = 'round'; g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x - b.vx * 0.05, b.y - b.vy * 0.05); g.stroke(); },
      word: (g, b) => words(g, b.word ?? '', b.x, b.y, b.r, b.color, b.color === '#ffffff' ? ink : '#ffffff'),
      act: (g, b, u) => { g.save(); g.globalAlpha = 1; b.act!(g, 1 - u); g.restore(); },
      ...more,
    };
  }
  add(b: Partial<Bit<K | BasicBit>> & { kind: K | BasicBit; x: number; y: number }): void {
    if (this.list.length >= this.most) return;
    const t = b.t ?? 0.3;
    this.list.push({ vx: 0, vy: 0, r: 10, color: '#fff', ...b, t, of: t });
  }
  /** Something with a drawing of its own that takes so many seconds, and begins after `wait`. */
  act(secs: number, act: Act, wait = 0): void {
    if (this.list.length < this.most) this.list.push({ kind: 'act', x: 0, y: 0, vx: 0, vy: 0, r: 0, color: '', t: secs + wait, of: secs, act });
  }
  /** A few dots in all directions. */
  puff(x: number, y: number, n: number, color = '#ffffff', v = 120): void {
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU; this.add({ kind: 'dot', x, y, vx: Math.cos(a) * v * Math.random(), vy: Math.sin(a) * v * 0.5 * Math.random() - 30, t: 0.25 + Math.random() * 0.2, r: 5 + Math.random() * 6, color }); }
  }
  clear(): void { this.list = []; }
  /** How many there are just now. */
  get count(): number { return this.list.length; }
  /** Moves them on and draws them. Call once a frame, with 0 while the game waits. */
  draw(g: CanvasRenderingContext2D, dt: number): void {
    this.list = this.list.filter((b) => (b.t -= dt) > 0);
    for (const b of this.list) {
      if (b.t > b.of) continue;
      const u = b.t / b.of;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.fall) b.vy += b.fall * dt;
      if (b.drag) { const k = Math.max(0, 1 - b.drag * dt); b.vx *= k; b.vy *= k; }
      if (b.spin) b.turn = (b.turn ?? 0) + b.spin * dt;
      g.globalAlpha = Math.min(1, u * 1.6);
      this.art[b.kind](g, b, u);
    }
    g.globalAlpha = 1;
  }
}
