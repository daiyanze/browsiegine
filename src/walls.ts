// Turns page elements into raised blocks. The element itself stays untouched and acts as
// the roof; this module paints the wall that shows below it, once per block, and caches it.
//
// Pictures are drawn onto small canvases to give their wall the colours of the picture.
// Those canvases are only ever drawn, never read back, so pictures from other sites work too.
import { PageBlock } from './block';
import { clamp } from './math';

export interface WallArt {
  img: HTMLCanvasElement;
  /** Where the bitmap sits relative to the block's top left corner, in CSS px. */
  dy: number;
  w: number;
  h: number;
  /** The wall follows the outline of a (possibly see-through) picture instead of its box. */
  cutout: boolean;
  /** Corner radius of the roof. */
  r: number;
  born: number;
  // What it was painted for, to notice when it is out of date.
  bw: number;
  bh: number;
  wall: number;
  loaded: boolean;
}

/** How a game's walls differ from plain ones. */
export interface WallStyle<B extends PageBlock> {
  /** Colour of the wall. Null takes it from the element. Pictures always colour their own. */
  side?(b: B): Rgb | null;
  /** Paints on the finished wall, which begins `b.h` below the origin and is `b.wall` high. */
  decorate?(c: CanvasRenderingContext2D, b: B): void;
}

const MAX_CACHE = 260;
const CUTOUT_AREA = 40000;

export type Rgb = [number, number, number];
type Pic = HTMLImageElement | HTMLVideoElement | HTMLCanvasElement;

function parse(color: string): [number, number, number, number] | null {
  const m = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/.exec(color);
  return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null;
}

const css = (c: Rgb, k: number) => `rgb(${c.map((v) => Math.min(255, Math.round(v * k))).join()})`;

/** Side colour for a roof colour: darker, except that near-black roofs get lighter walls so they stay visible. */
function sideOf(c: Rgb): Rgb {
  const lum = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
  return lum < 60 ? [c[0] * 0.8 + 44, c[1] * 0.8 + 46, c[2] * 0.8 + 58] : [c[0] * 0.74, c[1] * 0.74, c[2] * 0.76];
}

/** The colour of an element: its background, else its border, else what is behind it. */
function edgeColor(el: Element): Rgb {
  const cs = getComputedStyle(el);
  const own = parse(cs.backgroundColor);
  if ((!own || own[3] <= 0.5) && parseFloat(cs.borderBottomWidth) >= 2 && cs.borderBottomStyle !== 'none') {
    const b = parse(cs.borderBottomColor);
    if (b && b[3] > 0.5) return [b[0], b[1], b[2]];
  }
  for (let e: Element | null = el, i = 0; e && i < 14; e = e.parentElement, i++) {
    const c = parse(getComputedStyle(e).backgroundColor);
    if (c && c[3] > 0.5) return [c[0], c[1], c[2]];
  }
  return [255, 255, 255];
}

function pictureOf(el: Element): Pic | null {
  if (el instanceof HTMLImageElement || el instanceof HTMLVideoElement || el instanceof HTMLCanvasElement) return el;
  return el.localName === 'picture' ? el.querySelector('img') : null;
}

function sizeOf(p: Pic): [number, number] {
  if (p instanceof HTMLImageElement) return p.complete ? [p.naturalWidth || p.width, p.naturalHeight || p.height] : [0, 0];
  if (p instanceof HTMLVideoElement) return p.readyState >= 2 ? [p.videoWidth, p.videoHeight] : [0, 0];
  return [p.width, p.height];
}

/** Draws the picture the way the page shows it in a w by h box, honouring object-fit. */
function paint(c: CanvasRenderingContext2D, p: Pic, w: number, h: number): void {
  const [nw, nh] = sizeOf(p);
  if (!nw || !nh) return;
  const fit = p instanceof HTMLCanvasElement ? 'fill' : getComputedStyle(p).objectFit;
  let dw = w;
  let dh = h;
  if (fit === 'cover' || fit === 'contain' || fit === 'scale-down') {
    let k = fit === 'cover' ? Math.max(w / nw, h / nh) : Math.min(w / nw, h / nh);
    if (fit === 'scale-down') k = Math.min(1, k);
    dw = nw * k;
    dh = nh * k;
  } else if (fit === 'none') {
    dw = nw;
    dh = nh;
  }
  c.drawImage(p, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

function radiusOf(el: Element, w: number, h: number): number {
  const read = (e: Element) => {
    const v = getComputedStyle(e).borderBottomLeftRadius;
    const n = parseFloat(v) || 0;
    return v.includes('%') ? (n / 100) * Math.min(w, h) : n;
  };
  let r = read(el);
  const p = el.parentElement;
  // Pictures are often rounded by the box that clips them.
  if (!r && p && Math.abs(p.clientWidth - w) < 3 && Math.abs(p.clientHeight - h) < 3) r = read(p);
  return clamp(r, 0, Math.min(w, h) / 2);
}

export class Walls<B extends PageBlock = PageBlock> {
  private cache = new Map<number, WallArt>();
  private budget = 0;
  dpr = 1;

  constructor(private style: WallStyle<B> = {}) {}

  /** Call once per frame. Limits how many walls are painted in it. */
  begin(): void {
    this.budget = 5;
  }

  clear(): void {
    this.cache.clear();
  }

  /** The wall as last painted, also for a block that is already gone. */
  peek(id: number): WallArt | undefined {
    return this.cache.get(id);
  }

  get(b: B, time: number): WallArt | null {
    const old = this.cache.get(b.id);
    if (old && old.bw === b.w && old.bh === b.h && old.wall === b.wall && (old.loaded || time - old.born < 2)) return old;
    if (this.budget <= 0) return old || null;
    this.budget--;
    const art = this.build(b);
    art.born = old ? old.born : time;
    if (old && !old.loaded) art.born = art.loaded ? old.born : time;
    this.cache.delete(b.id);
    this.cache.set(b.id, art);
    if (this.cache.size > MAX_CACHE) this.cache.delete(this.cache.keys().next().value as number);
    return art;
  }

  private build(b: B): WallArt {
    const { w, h, wall: H } = b;
    const pic = b.role === 'picture' ? pictureOf(b.el) : null;
    const loaded = !pic || sizeOf(pic)[0] > 0;
    const r = radiusOf(b.el, w, h);
    const cutout = !!pic && loaded && !(pic instanceof HTMLVideoElement) && w * h <= CUTOUT_AREA;
    const top = cutout ? 0 : h - r;
    const img = document.createElement('canvas');
    const k = this.dpr;
    img.width = Math.max(1, Math.ceil(w * k));
    img.height = Math.max(1, Math.ceil((h + H - top) * k));
    const c = img.getContext('2d')!;
    c.setTransform(k, 0, 0, k, 0, -top * k);
    const art: WallArt = { img, dy: top, w: img.width / k, h: img.height / k, cutout, r, born: 0, bw: w, bh: h, wall: H, loaded };
    try {
      if (cutout) this.cutout(c, pic!, w, h, H, r);
      else this.box(c, b, pic, w, h, H, r);
    } catch {
      /* a broken picture just has no wall */
    }
    return art;
  }

  /** Stacks darkened copies of a small picture below itself, so logos and icons look thick too. */
  private cutout(c: CanvasRenderingContext2D, pic: Pic, w: number, h: number, H: number, r: number): void {
    const one = document.createElement('canvas');
    one.width = c.canvas.width;
    one.height = c.canvas.height;
    const o = one.getContext('2d')!;
    o.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    o.beginPath();
    o.roundRect(0, 0, w, h, r);
    o.clip();
    paint(o, pic, w, h);
    const stamp = (y: number) => c.drawImage(one, 0, y, one.width / this.dpr, one.height / this.dpr);
    for (let y = H; y >= 1; y--) stamp(y);
    c.globalCompositeOperation = 'source-atop';
    c.fillStyle = 'rgba(70,76,100,.35)';
    c.fillRect(0, 0, w, h + H);
    c.fillStyle = 'rgba(8,10,24,.35)';
    c.fillRect(0, 0, w, h + H);
    c.globalCompositeOperation = 'destination-out';
    stamp(0);
  }

  private box(c: CanvasRenderingContext2D, b: B, pic: Pic | null, w: number, h: number, H: number, r: number): void {
    // Everything except the roof, then only the shape of the wall.
    const outside = new Path2D();
    outside.rect(-2, -2, w + 4, h + H + 4);
    outside.roundRect(0, 0, w, h, r);
    c.clip(outside, 'evenodd');
    const face = new Path2D();
    const from = Math.min(h / 2, H);
    face.roundRect(0, from, w, h + H - from, [0, 0, r, r]);
    c.clip(face);

    if (b.role === 'picture') {
      c.fillStyle = '#5b6380';
      c.fillRect(0, h - r, w, H + r);
      if (pic && sizeOf(pic)[0]) {
        // Smear the lowest rows of the picture down the wall.
        const row = document.createElement('canvas');
        row.width = Math.max(1, Math.round(w / 6));
        row.height = Math.max(4, Math.round(h / 6));
        const q = row.getContext('2d')!;
        q.scale(row.width / w, row.height / h);
        paint(q, pic, w, h);
        c.imageSmoothingEnabled = false;
        c.drawImage(row, 0, row.height - 2, row.width, 1, 0, h - r, w, H + r);
        c.fillStyle = 'rgba(96,104,134,.28)';
        c.fillRect(0, h - r, w, H + r);
      }
      c.fillStyle = 'rgba(8,10,24,.36)';
      c.fillRect(0, h - r, w, H + r);
    } else {
      const side = this.style.side?.(b) || sideOf(edgeColor(b.el));
      c.fillStyle = css(side, 1);
      c.fillRect(0, h - r, w, H + r);
      c.fillStyle = 'rgba(8,10,24,.13)';
      for (let x = 16; x < w - 2; x += 16) c.fillRect(x, h - r, 2, H + r);
    }
    this.style.decorate?.(c, b);
    c.fillStyle = 'rgba(255,255,255,.3)';
    c.fillRect(0, h, w, H >= 8 ? 2 : 1);
    c.fillStyle = 'rgba(8,10,24,.35)';
    c.fillRect(0, h + H - (H >= 8 ? 3 : 1), w, 3);
  }
}
