import { Pace } from './pace';
import { easeTo, picture, watch } from './picture';

/**
 * Draws a 2D game less sharp while this device is too slow for it, and sharp again when it can be. Call it once. It needs a `Loop` that
 * was started, and a canvas that takes its size from `fillWindow` or `picture.scale` whenever the window says `resize`. On a page
 * with a `Stage` it does nothing, as `Stage.ease` does the same there and leaves what lies over the world sharp. `autoSharp(false)` ends it.
 */
export function autoSharp(on = true): void {
  if (on === !!watch.drawn) return;
  if (!on) { watch.drawn = null; easeTo(1); return; }
  const pace = new Pace();
  watch.drawn = (ms) => {
    if (watch.staged) { easeTo(1); return; }
    // Words are on the same canvas, so never fewer than three pixels for four of the page.
    const least = Math.min(1, Math.max(0.5, (0.75 * picture.eased) / picture.scale()));
    if (pace.tell(ms, picture.limit, 1, least)) easeTo(pace.share(1, least));
  };
}
