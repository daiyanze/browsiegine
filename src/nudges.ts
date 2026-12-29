import type { Pad } from './pad';

/** Seconds until a direction that is held repeats, and between the times after that. */
const FIRST = 0.38;
const NEXT = 0.11;

/** The cross or the left stick as single steps up, down, left or right, which repeat while it is held. For cursors and lists. */
export class Nudges {
  private held: [number, number] | null = null;
  private wait = 0;
  constructor(private pad: Pad<any>) {}

  /** Call for every picture, after `pad.read()`. Null when there is no step now. */
  read(dt: number): [x: number, y: number] | null {
    const way = this.way(), { held } = this;
    this.held = way;
    if (!way) return null;
    if (held && held[0] === way[0] && held[1] === way[1]) { if ((this.wait -= dt) > 0) return null; this.wait = NEXT; } else this.wait = FIRST;
    return way;
  }
  /** What is held now does not count until it has been held for a while. */
  clear(): void { this.held = this.way(); this.wait = FIRST; }

  private way(): [number, number] | null {
    const { pad } = this, { x, y } = pad.left;
    for (const [b, w] of [['up', [0, -1]], ['down', [0, 1]], ['left', [-1, 0]], ['right', [1, 0]]] as ['up', [number, number]][]) if (pad.pull(b) > 0.5) return w;
    if (Math.max(Math.abs(x), Math.abs(y)) < 0.5) return null;
    return Math.abs(x) > Math.abs(y) ? [Math.sign(x), 0] : [0, Math.sign(y)];
  }
}
