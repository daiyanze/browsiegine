const PAD = 3;
const TAU = Math.PI * 2;

/** How the one picture is bent into a pose. Everything is measured from the feet. */
export interface Pose {
  x: number;
  y: number;
  /** 1 as in the picture, -1 the other way. */
  face?: number;
  /** Radians, forwards. */
  turn?: number;
  wide?: number;
  tall?: number;
  /** Leans over without lifting the feet, forwards if negative. */
  lean?: number;
  /** Turns around a point this far above the feet instead of the feet. */
  middle?: number;
  alpha?: number;
  /** Size in the world of one pixel of the picture. */
  size?: number;
}

/** A picture once it can be drawn. Not with `decode`, which refuses good pictures on some Androids. */
const picture = (src: string): Promise<HTMLImageElement> => new Promise((done, fail) => {
  const i = new Image();
  i.onload = () => done(i);
  i.onerror = () => fail(new Error(`no picture: ${src.slice(0, 60)}`));
  i.src = src;
});

/** Pictures of pixel animals, all of one size, with a coloured edge all around. */
export class Figures<Id extends string> {
  private pictures = new Map<Id, HTMLImageElement[]>();
  private baked = new Map<string, HTMLCanvasElement>();

  /** `w` by `h` pixels each, standing on pixel `footX`, `footY`. `sharp` is how many canvas pixels each of them is kept at. */
  constructor(private w: number, private h: number, private footX: number, private footY: number, private sharp = 4) {}

  async load(all: Record<Id, string[]>): Promise<void> {
    await Promise.all((Object.entries(all) as [Id, string[]][]).map(async ([id, list]) => {
      this.pictures.set(id, await Promise.all(list.map(picture)));
    }));
  }
  picture(id: Id, n = 0): HTMLImageElement { return this.pictures.get(id)![n]; }

  /** Picture `n` with an edge, or, with `all`, all in one colour. Made once and kept. */
  look(id: Id, n: number, edge: string, all = ''): HTMLCanvasElement {
    const key = `${id} ${n} ${edge} ${all}`;
    const had = this.baked.get(key);
    if (had) return had;
    const k = this.sharp;
    const img = this.picture(id, n);
    const make = () => {
      const c = document.createElement('canvas');
      c.width = (this.w + PAD * 2) * k;
      c.height = (this.h + PAD * 2) * k;
      const g = c.getContext('2d')!;
      g.imageSmoothingEnabled = false;
      return [c, g] as const;
    };
    const put = (g: CanvasRenderingContext2D) => g.drawImage(img, PAD * k, PAD * k, this.w * k, this.h * k);
    const flat = (color: string) => { const [c, g] = make(); put(g); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height); return c; };
    const [c, g] = make();
    const rim = flat(edge);
    for (let i = 0; i < 12; i++) g.drawImage(rim, Math.cos((i / 12) * TAU) * k * 1.5, Math.sin((i / 12) * TAU) * k * 1.5);
    if (all) g.drawImage(flat(all), 0, 0); else put(g);
    this.baked.set(key, c);
    return c;
  }

  draw(g: CanvasRenderingContext2D, id: Id, n: number, edge: string, pose: Pose, all = ''): void {
    const { x, y, face = 1, turn = 0, wide = 1, tall = 1, lean = 0, middle = 0, alpha = 1, size = 2 } = pose;
    g.save();
    g.translate(x, y - middle);
    g.globalAlpha = alpha;
    g.scale(face, 1);
    g.rotate(turn);
    g.transform(wide, 0, lean, tall, 0, 0);
    g.drawImage(this.look(id, n, edge, all), -(this.footX + PAD) * size, -(this.footY + PAD) * size + middle, (this.w + PAD * 2) * size, (this.h + PAD * 2) * size);
    g.restore();
  }
}
