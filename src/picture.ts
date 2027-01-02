/** How many rooms with friends are open now. */
let rooms = 0;
let fps = 0, sharp = 2, together = false, eased = 1;
/** So that everything is made anew in its new size. */
const anew = (): void => { if (typeof window !== 'undefined') dispatchEvent(new Event('resize')); };

/** Pictures a second while nobody does anything. More than 10, or `Loop` would have to cut the time between two of them short. */
const SLOW = 12;
/** What counts as doing something. A gamepad and a phone that is one say so by themselves, with `stir`. */
const STIRS = ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'wheel', 'scroll', 'keydown', 'keyup', 'focus', 'resize', 'visibilitychange'];
let calm = false, doze = 30, since = 0;
/** Somebody is there. */
export const stir = (): void => { since = performance.now(); };
/** Whether nobody has done anything for so long that few pictures will do. */
export const dozing = (): boolean => calm && doze > 0 && !rooms && !together && performance.now() - since > doze * 1000;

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
  /**
   * Whether the game only waits for the player, as behind a title or a pause. When then nothing was touched or pressed for
   * `doze` seconds, `Loop` shows 12 pictures a second until something is. With friends it does not. `Shell` sets this by itself.
   */
  get calm(): boolean { return calm; },
  set calm(on: boolean) {
    if (on === calm) return;
    calm = on;
    if (typeof window === 'undefined') return;
    stir();
    for (const e of STIRS) if (on) addEventListener(e, stir, { capture: true, passive: true }); else removeEventListener(e, stir, true);
  },
  /** Whether it is down to few pictures now, for a game that calls `requestAnimationFrame` itself. */
  get dozing(): boolean { return dozing(); },
  /** After how many seconds, see `calm`. 0 is never, such as for a title that is a film. */
  get doze(): number { return doze; },
  set doze(secs: number) { doze = secs > 0 ? secs : 0; },
  /** The most pixels for each CSS pixel, along each side. Another one lets the window say `resize`, so that everything is made anew. */
  get sharp(): number { return sharp; },
  set sharp(v: number) {
    const to = v > 0 ? Math.max(0.5, v) : 2;
    if (to === sharp) return;
    sharp = to;
    anew();
  },
  /** How much of the sharpness `autoSharp` leaves now, 1 for all of it. */
  get eased(): number { return eased; },
  /** The limit that holds now: `fps`, but 0 while playing with friends, and few while nobody is there, see `calm`. */
  get limit(): number { return rooms || together ? 0 : dozing() ? Math.min(SLOW, fps || SLOW) : fps; },
  /** Pixels for each CSS pixel, for a canvas that you size yourself. At most `most`, `sharp` and what the screen has, and less while `autoSharp` finds that too much. */
  scale(most = 2): number { return Math.min(most, sharp, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1) * eased; },
};
/** A room opens or is over. */
export const roomed = (by: 1 | -1): void => { rooms += by; };
/** For `autoSharp`. */
export const easeTo = (share: number): void => { if (share !== eased) { eased = share; anew(); } };
/**
 * Who wants to know how long pictures take: `drawn` hears after each picture of a `Loop` how many milliseconds it came after the one
 * before. That is before the next one is drawn, as another size empties the canvas. A `Stage` looks after itself, and says so with `staged`.
 */
export const watch: { drawn: ((ms: number) => void) | null; staged: boolean } = { drawn: null, staged: false };
