import { Capture, SenseError } from './sense';

/** What moves is looked for in a picture of so many dots. */
const W = 64;
const H = 48;
/** A dot has to change by this much, of 255, to have moved. Less is noise. */
const STIR = 22;

/**
 * The camera of the device, as a picture to draw and as something to play with by moving in front of
 * it. Nothing is kept or sent. The view onto the world of a game is `Camera`.
 */
export class Webcam {
  /** The picture itself, for what the engine does not do, such as a texture or finding hands. It is not mirrored. */
  readonly video = document.createElement('video');
  /** Whether it is shown as in a mirror. `open` turns it on, except for the camera on the back of a phone. */
  mirrored = true;
  private held: Capture;
  private g: CanvasRenderingContext2D | null = null;
  private was: Uint8Array | null = null;
  private stirred = new Uint8Array(W * H);
  private time = -1;
  private shape = 0;

  /** `lost` runs when the camera is pulled out or taken away, or cannot be had again after the page was out of sight. */
  constructor(lost: () => void = () => {}) {
    const over = () => { this.shut(); lost(); };
    this.held = new Capture('videoinput', { lost: over, gone: () => { this.video.srcObject = null; this.forget(); }, back: () => { void this.show().catch(over); } });
    // Without these an iPhone shows it over the whole screen, or not at all.
    this.video.playsInline = this.video.muted = true;
  }

  /**
   * Out of sight the camera is closed, and opened again when the page is back: until then it is not `live`. True keeps
   * it open, such as for a recording.
   */
  get stays(): boolean { return this.held.stays; }
  set stays(on: boolean) { this.held.stays = on; }
  /** Whether there is a picture. */
  get live(): boolean { return !!this.held.stream && this.video.readyState >= 2; }

  /**
   * Opens the camera, for which the browser asks the player. Call it from a press. `back` is the one on the
   * back of a phone, `id` is one from `cams`. Called again, it changes. Throws a `SenseError`.
   */
  async open(which: { back?: boolean; id?: string } = {}): Promise<void> {
    const { back = false, id } = which, size = { width: { ideal: 640 }, height: { ideal: 480 } };
    if (!(await this.held.open({ video: { ...size, ...(id ? { deviceId: { exact: id } } : { facingMode: back ? 'environment' : 'user' }) } }))) return;
    this.mirrored = this.held.stream!.getVideoTracks()[0]?.getSettings().facingMode !== 'environment';
    await this.show();
  }
  private async show(): Promise<void> {
    const stream = this.held.stream;
    this.forget();
    this.video.srcObject = stream;
    try { await this.video.play(); } catch {
      // Shut or changed meanwhile, which is no mistake.
      if (this.held.stream !== stream) return;
      this.shut();
      throw new SenseError('busy');
    }
  }
  /** Closes the camera, and its light goes out. */
  shut(): void { this.held.shut(); this.video.srcObject = null; this.forget(); }
  /** The cameras of this device. Browsers only name them after `open`. */
  cams(): Promise<{ id: string; name: string }[]> { return this.held.list(); }

  /** Draws the picture so that it fills this place. What does not fit is cut off evenly. */
  draw(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    if (!this.live || !(w > 0 && h > 0)) return;
    const { videoWidth: vw, videoHeight: vh } = this.video, k = Math.min(vw / w, vh / h), sw = w * k, sh = h * k;
    g.save();
    g.translate(this.mirrored ? x + w : x, y);
    if (this.mirrored) g.scale(-1, 1);
    g.drawImage(this.video, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, w, h);
    g.restore();
  }

  /**
   * Looks for what has moved. Call it once for every picture, before `stir` and `where`. `shape` is the width
   * by the height of the place it is drawn at, so that both see the same part.
   */
  look(shape = this.video.videoWidth / this.video.videoHeight): void {
    if (!this.live || !(shape > 0)) return;
    if (shape !== this.shape) { this.forget(); this.shape = shape; }
    // The camera is slower than the screen. Until it has something new, what was found still holds.
    if (this.video.currentTime === this.time) return;
    this.time = this.video.currentTime;
    if (!this.g) {
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      this.g = c.getContext('2d', { willReadFrequently: true })!;
    }
    // As wide as it is drawn, then pressed into the dots.
    this.g.setTransform(W / shape, 0, 0, H, 0, 0);
    this.draw(this.g, 0, 0, shape, 1);
    const { data } = this.g.getImageData(0, 0, W, H), now = new Uint8Array(W * H), { was } = this;
    for (let i = 0; i < now.length; i++) now[i] = (data[i * 4] * 3 + data[i * 4 + 1] * 6 + data[i * 4 + 2]) / 10;
    this.was = now;
    if (!was) return;
    // The camera makes everything brighter or darker by itself. What most dots did is that, and not a movement.
    const all = Int16Array.from(now, (v, i) => v - was[i]).sort(), mid = all[all.length >> 1];
    for (let i = 0; i < now.length; i++) this.stirred[i] = +(Math.abs(now[i] - was[i] - mid) > STIR);
  }
  /** How much of a part of the picture moves, 0 to 1. Its place goes from 0 to 1 too, from the upper left as it is seen. */
  stir(x = 0, y = 0, w = 1, h = 1): number {
    const [l, r] = span(x, w, W), [t, b] = span(y, h, H);
    let n = 0;
    for (let j = t; j < b; j++) for (let i = l; i < r; i++) n += this.stirred[j * W + i];
    return r > l && b > t ? n / ((r - l) * (b - t)) : 0;
  }
  /** The middle of everything that moves, from 0 to 1 as in `stir`, or null while all is still. */
  where(): { x: number; y: number } | null {
    let n = 0, x = 0, y = 0;
    this.stirred.forEach((on, i) => { if (on) { n++; x += i % W; y += Math.floor(i / W); } });
    // A few dots are noise.
    return n < 12 ? null : { x: (x / n + 0.5) / W, y: (y / n + 0.5) / H };
  }

  private forget(): void { this.was = null; this.stirred.fill(0); this.time = -1; }
}

/** The dots from `at` on, at least one if any of it is in the picture. */
function span(at: number, size: number, n: number): [number, number] {
  const from = Math.max(0, Math.min(n, Math.floor(at * n)));
  return [from, Math.max(from, Math.min(n, Math.ceil((at + size) * n)))];
}
