import * as THREE from 'three';

/** Where a picture lies on an atlas: left, top, right and bottom, 0 to 1. */
export interface Spot { l: number; t: number; r: number; b: number }

/**
 * Many small pictures on one large one, so that all that shows them is drawn at once. Fill it before
 * the first picture is drawn, or call `changed` afterwards.
 */
export class Atlas {
  readonly canvas = document.createElement('canvas');
  /** @internal */ readonly map: THREE.CanvasTexture;
  private g: CanvasRenderingContext2D;
  private x = 0;
  private y = 0;
  private row = 0;

  /**
   * `crisp` is for pixel art. `gap` keeps neighbours from showing at the rims, from afar too. All
   * pictures begin at a multiple of it: one of 8, 16 or 32 keeps them sharp when they are drawn that much smaller.
   */
  constructor(w: number, h: number, crisp = false, private gap = 4) {
    this.canvas.width = w;
    this.canvas.height = h;
    this.g = this.canvas.getContext('2d')!;
    this.g.imageSmoothingEnabled = false;
    // For faces that show a plain colour instead of a picture.
    this.g.fillStyle = '#fff';
    this.g.fillRect(w - 4, h - 4, 4, 4);
    this.map = new THREE.CanvasTexture(this.canvas);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 8;
    if (crisp) { this.map.magFilter = this.map.minFilter = THREE.NearestFilter; this.map.generateMipmaps = false; }
  }

  /** Puts a picture on it and says where it is. */
  add(pic: HTMLCanvasElement | HTMLImageElement): Spot {
    const { width: w, height: h } = pic, { gap, canvas: c } = this;
    if (this.x + w + gap * 2 > c.width) { this.x = 0; this.y += this.row; this.row = 0; }
    if (w + gap * 2 > c.width || this.y + h + gap * 2 > c.height) throw new Error(`atlas is full: ${w}×${h} does not fit`);
    const x = this.x + gap, y = this.y + gap;
    this.paint(pic, x, y);
    const whole = (n: number): number => (gap ? Math.ceil(n / gap) * gap : n) + gap * 2;
    this.x += whole(w);
    this.row = Math.max(this.row, whole(h));
    return { l: x / c.width, t: y / c.height, r: (x + w) / c.width, b: (y + h) / c.height };
  }
  /** Puts another picture of the same size in the place of one. */
  swap(at: Spot, pic: HTMLCanvasElement | HTMLImageElement): void {
    this.paint(pic, Math.round(at.l * this.canvas.width), Math.round(at.t * this.canvas.height));
    this.changed();
  }
  private paint(pic: HTMLCanvasElement | HTMLImageElement, x: number, y: number): void {
    const { width: w, height: h } = pic, { gap } = this;
    // The outermost pixels are carried on into the gap, or a light line would show where two pictures meet.
    const across = [[0, 1, x - gap, gap], [0, w, x, w], [w - 1, 1, x + w, gap]], down = [[0, 1, y - gap, gap], [0, h, y, h], [h - 1, 1, y + h, gap]];
    if (gap) for (const [sy, sh, dy, dh] of down) for (const [sx, sw, dx, dw] of across) if (sw !== w || sh !== h) this.g.drawImage(pic, sx, sy, sw, sh, dx, dy, dw, dh);
    this.g.drawImage(pic, x, y);
  }
  changed(): void { this.map.needsUpdate = true; }
  dispose(): void { this.map.dispose(); }
}
