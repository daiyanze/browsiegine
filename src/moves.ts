/** Pictures that follow one another: a walk, a blow, a fall. */
export interface Move {
  /** The numbers of the pictures in their order. The same one may come more than once. */
  show: readonly number[];
  /** How long each picture stays, one for all or one for each. 0.1 if left out. In seconds, or in whatever else you count. */
  secs?: number | readonly number[];
  /** Stays on the last picture instead of beginning again, for lying down or opening a door. */
  once?: boolean;
}

const secsOf = (m: Move, i: number): number => (typeof m.secs === 'object' ? m.secs[i] : m.secs ?? 0.1);
const length = (m: Move): number => m.show.reduce((sum, _, i) => sum + secsOf(m, i), 0);
/** Which place in `show` it has come to. The little extra is for sums like 0.1 + 0.2. */
const place = (m: Move, t: number): number => {
  const all = length(m), last = m.show.length - 1;
  let left = (m.once ? Math.max(0, t) : ((t % all) + all) % all) + 1e-9;
  if (!m.once && left >= all) left -= all;
  for (let i = 0; i < last; i++) if ((left -= secsOf(m, i)) < 0) return i;
  return last;
};

/**
 * The picture of a move after `t`. For games whose rules already count the time of a blow, or that
 * walk by distance: then `t` is how far it went, and `secs` how far it goes on one picture.
 */
export function pictureAt(m: Move, t: number): number { return m.show[place(m, t)]; }

/**
 * Which picture somebody shows just now. `be` says what it does all along, such as standing or
 * walking; `play` puts a blow over that, which ends by itself. One of these for each figure.
 */
export class Moves<Name extends string> {
  private base: Name;
  private t = 0;
  private act: Name | null = null;
  private actT = 0;

  /** `first` is what it does at the start. Many figures may share the same `all`. */
  constructor(private all: Readonly<Record<Name, Move>>, first: NoInfer<Name>) {
    for (const [name, m] of Object.entries(all) as [Name, Move][]) {
      if (!m.show.length || (typeof m.secs === 'object' && m.secs.length !== m.show.length) || m.show.some((_, i) => !(secsOf(m, i) > 0))) throw new Error(`the move ${name} needs pictures, and a time above 0 for each`);
    }
    this.base = first;
  }

  /** What it does from now on. Call it as often as you like: what it does already goes on. */
  be(name: Name): void { if (name !== this.base) { this.base = name; this.t = 0; } }
  /** Does this once, from its start, and then goes back to what it was doing. */
  play(name: Name): void { this.act = name; this.actT = 0; }
  /** Breaks off what `play` began. */
  stop(): void { this.act = null; }

  /**
   * Call once a frame, with 0 while the game waits. `pace` makes what it does all along faster or
   * slower, but not what `play` began. True if there is another picture now, for steps that are heard.
   */
  step(dt: number, pace = 1): boolean {
    const name = this.now, at = this.place;
    if (this.act !== null) {
      this.actT += dt;
      dt = this.actT + 1e-9 - length(this.all[this.act]);
      if (dt >= 0) this.act = null;
    }
    if (this.act === null) this.t += dt * pace;
    return name !== this.now || at !== this.place;
  }
  /** The number of the picture to draw. */
  get picture(): number { return this.all[this.now].show[this.place]; }
  /** The move that is seen. */
  get now(): Name { return this.act ?? this.base; }
  /** Whether something that `play` began is still going on. */
  get busy(): boolean { return this.act !== null; }

  private get place(): number { return place(this.all[this.now], this.act === null ? this.t : this.actT); }
}
