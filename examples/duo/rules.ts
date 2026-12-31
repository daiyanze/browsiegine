// The rules know nothing of the network: they take what everybody does and move one step on.
import { Rng } from '../../src';

export const W = 960;
export const H = 600;
export const GOAL = 10;
const DT = 1 / 60;

export interface Act { x: number; y: number; dash: boolean }
/** Others can send anything, so only what makes sense goes on to the rules. */
export const legal = (a: any): Act | null => (a && Number.isFinite(a.x) && Number.isFinite(a.y) ? { x: Math.max(-1, Math.min(1, a.x)), y: Math.max(-1, Math.min(1, a.y)), dash: a.dash === true } : null);
export interface Player { id: number; x: number; y: number; vx: number; vy: number; score: number; rest: number }
export interface State { players: Player[]; stars: { id: number; x: number; y: number }[]; next: number; won: number; /** Where chance stands, for the one who follows a host that is gone. */ chance: number }
export type Event = { kind: 'star' | 'dash' | 'won'; by: number; x: number; y: number };

/** One step of one player. */
function walk(p: Player, a: Act, dashed?: () => void): void {
  const n = Math.max(1, Math.hypot(a.x, a.y));
  p.rest = Math.max(0, p.rest - DT);
  p.vx += (a.x / n) * 2200 * DT;
  p.vy += (a.y / n) * 2200 * DT;
  if (a.dash && !p.rest && (a.x || a.y)) { p.vx += (a.x / n) * 620; p.vy += (a.y / n) * 620; p.rest = 1.2; dashed?.(); }
  p.vx *= 0.9; p.vy *= 0.9;
  p.x = Math.min(W - 22, Math.max(22, p.x + p.vx * DT * 1.4));
  p.y = Math.min(H - 22, Math.max(22, p.y + p.vy * DT * 1.4));
}

export class Sim {
  /** So that every player moves at once on its own device, without waiting for the host. */
  static readonly own = { of: (s: State, me: number) => s.players.find((p) => p.id === me), move: (p: Player, a: Act, s: State) => { if (s.won < 0) walk(p, a); } };
  readonly s: State = { players: [], stars: [], next: 1, won: -1, chance: 0 };
  private rng: Rng;
  constructor(seed: number, ids: number[], private happened: (e: Event) => void) {
    this.rng = new Rng(seed);
    this.s.players = ids.map((id, i) => ({ id, x: (W * (i + 1)) / (ids.length + 1), y: H / 2, vx: 0, vy: 0, score: 0, rest: 0 }));
    for (let i = 0; i < 4; i++) this.star();
  }
  private star(): void { this.s.stars.push({ id: this.s.next++, x: this.rng.range(40, W - 40), y: this.rng.range(40, H - 40) }); this.s.chance = this.rng.state; }
  /** Goes on from the state of another device. */
  load(s: State): void { Object.assign(this.s, s); this.rng.state = s.chance; }

  step(inputs: Record<number, Act>): void {
    if (this.s.won >= 0) return;
    for (const p of this.s.players) walk(p, inputs[p.id] ?? { x: 0, y: 0, dash: false }, () => this.happened({ kind: 'dash', by: p.id, x: p.x, y: p.y }));
    for (const star of [...this.s.stars]) {
      const p = this.s.players.find((p) => Math.hypot(p.x - star.x, p.y - star.y) < 38);
      if (!p) continue;
      this.s.stars = this.s.stars.filter((x) => x !== star);
      this.star();
      p.score++;
      this.happened({ kind: 'star', by: p.id, x: star.x, y: star.y });
      if (p.score >= GOAL) { this.s.won = p.id; this.happened({ kind: 'won', by: p.id, x: p.x, y: p.y }); }
    }
  }
}
