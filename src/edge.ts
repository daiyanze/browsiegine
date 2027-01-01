import type { Box } from './hits';
import { clamp } from './math';

/** A place at the edge of the picture, and the way from there to what is out of sight: `turn` is for `rotate`, 0 points to the right. */
export interface Edge { x: number; y: number; turn: number }

/**
 * Where to draw the arrow to something that is out of sight, or null while it is in sight. What the arrow looks like is up to the game.
 *
 * (x, y) is the target and `view` the part of the picture in which arrows may be: leave out a margin for the arrow
 * itself, and whatever buttons cover. Both are in the same units, those of the screen or those of the world. The arrow lies on the line to
 * the target from `from`, for example the player, or else from the middle of `view`.
 */
export function atEdge(x: number, y: number, view: Box, from?: { x: number; y: number }): Edge | null {
  const right = view.x + view.w, low = view.y + (view.h ?? 0);
  if (x >= view.x && x <= right && y >= view.y && y <= low) return null;
  const a = from ? clamp(from.x, view.x, right) : view.x + view.w / 2, b = from ? clamp(from.y, view.y, low) : (view.y + low) / 2;
  const dx = x - a, dy = y - b;
  // How much of the way is over when the line leaves the view, to the sides and up or down.
  const k = Math.min(dx ? ((dx > 0 ? right : view.x) - a) / dx : 1, dy ? ((dy > 0 ? low : view.y) - b) / dy : 1);
  return { x: a + dx * k, y: b + dy * k, turn: Math.atan2(dy, dx) };
}
