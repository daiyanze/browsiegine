/** How many rooms with friends are open now. */
let rooms = 0;
let fps = 0, sharp = 2, together = false;

/**
 * How much the picture of this page may cost. More pictures and more pixels need more of the battery. `Loop`, `fillWindow`
 * and `Stage` go by it, and `Settings` sets it for the player.
 */
export const picture = {
  /** The most pictures in a second, or 0 for as many as the screen shows. With friends in a `Room` there are always as many, or they would see each other later. */
  get fps(): number { return fps; },
  set fps(v: number) { fps = v > 0 ? Math.max(10, v) : 0; },
  /** True while playing with friends in another way than in a `Room` of this page, which is noticed by itself. */
  get together(): boolean { return together; },
  set together(on: boolean) { together = on; },
  /** The most pixels for each CSS pixel, along each side. Another one lets the window say `resize`, so that everything is made anew. */
  get sharp(): number { return sharp; },
  set sharp(v: number) {
    const to = v > 0 ? Math.max(0.5, v) : 2;
    if (to === sharp) return;
    sharp = to;
    if (typeof window !== 'undefined') dispatchEvent(new Event('resize'));
  },
  /** The limit that holds now: `fps`, but 0 while playing with friends. */
  get limit(): number { return rooms || together ? 0 : fps; },
  /** Pixels for each CSS pixel, for a canvas that you size yourself. At most `most`, `sharp` and what the screen has. */
  scale(most = 2): number { return Math.min(most, sharp, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1); },
};
/** A room opens or is over. */
export const roomed = (by: 1 | -1): void => { rooms += by; };
