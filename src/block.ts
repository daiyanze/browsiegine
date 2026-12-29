// A block is one element of the page, as the engine sees it. All positions are in page
// coordinates (CSS px from the top-left of the document), so the page itself is the map and
// scrolling is the camera.
import { rectDist } from './math';

/** What an element is on the page. What it means in a game is up to the game. */
export type Role =
  /** Images, videos, canvases, icons and frames. */
  | 'picture'
  /** Buttons, checkboxes, menus: anything to press. */
  | 'button'
  /** Something to type into. */
  | 'field'
  | 'heading'
  | 'ad'
  /** A text link to another page. */
  | 'link'
  /** A box the page draws as raised or framed. */
  | 'panel';

export interface PageBlock {
  id: number;
  el: Element;
  role: Role;
  /** Can be damaged. */
  solid: boolean;
  /** Lies flat on the ground (text, small icons): it can be shot, but nobody bumps into it. */
  flat: boolean;
  /**
   * Height of the wall below the element. The element itself is the roof, so what stands on
   * the ground is the same rectangle moved down by this much. See `footDist`.
   */
  wall: number;
  /** Set once the space below the element was measured and `wall` is final. */
  walled: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  /** Removed from the map (element went away or turned out to be a floating bar). */
  gone: boolean;
  /** Where it links to, itself or through a link around it. */
  href: string | null;
  // Bookkeeping of the map.
  /** Query stamp used to dedupe spatial-grid results. */
  q: number;
  seen: number;
  c0x: number;
  c0y: number;
  c1x: number;
  c1y: number;
  vpTop: number;
  vpScroll: number;
}

/** What a game decides about the blocks on its map. */
export interface PageRules<B extends PageBlock> {
  hp(role: Role, w: number, h: number): number;
  /** How high the wall under a block would like to be. Tight spots get less, see `raiseWalls`. */
  wall(role: Role, w: number, h: number): number;
  /** Adds the game's own fields to a new block, on the same object. May also change `solid` and `flat`. */
  dress(b: PageBlock): B;
}

/** Distance from a point on the ground to the part of a block that stands on the ground. */
export function footDist(x: number, y: number, b: PageBlock): number {
  return rectDist(x, y, b.x, b.y + b.wall, b.w, b.h);
}
