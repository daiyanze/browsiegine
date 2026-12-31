type Files = string | readonly string[];
type Got<F> = F extends string ? HTMLImageElement : HTMLImageElement[];

/** How many are asked for at once. A browser would let the others wait anyway, and their time would run. */
const LANES = 6;
/** Seconds before what failed is asked for again. */
const AGAIN = [0.5, 1.5];

/** Which files `Assets` could not load, as addresses. Its `load` may simply be called again. */
export class AssetsError extends Error {
  constructor(readonly pictures: string[], readonly sounds: string[]) {
    super(`not loaded: ${[...pictures, ...sounds].map(brief).join(', ')}`);
    this.name = 'AssetsError';
  }
}

/**
 * The pictures and the recordings of a game, loaded together before it begins. What it gives goes into
 * `Figures`, `Clips`, `Stereo` or an `Atlas`, or is drawn as it is.
 */
export class Assets<const P extends Record<string, Files> = {}, const S extends Record<string, Files> = {}> {
  private pics = new Map<string, HTMLImageElement>();
  private takes = new Map<string, AudioBuffer>();
  private wanted: { pictures: string[]; sounds: string[] };
  private running: Promise<void> | null = null;

  /**
   * Each name has one address or several. `tell` hears the progress after every file. A file that takes
   * longer than `patience` seconds has failed.
   */
  constructor(private files: { pictures?: P; sounds?: S }, private tell: (progress: number) => void = () => {}, private patience = 60) {
    const all = (of: Record<string, Files> = {}) => [...new Set(Object.values(of).flat() as string[])];
    this.wanted = { pictures: all(files.pictures), sounds: all(files.sounds) };
  }

  /** How much is there, 0 to 1, counted in files. It never goes back. */
  get progress(): number {
    const { pictures, sounds } = this.wanted, n = pictures.length + sounds.length;
    return n ? (this.pics.size + this.takes.size) / n : 1;
  }

  /**
   * Done when everything can be drawn and played. What fails is asked for twice more by itself; if
   * something is still missing then, it throws an `AssetsError`. Called again, it loads only what is missing.
   */
  load(): Promise<void> { return (this.running ??= this.run().finally(() => { this.running = null; })); }

  /** The picture of that name, or all of them where the name has a list. Throws while one is not there. */
  picture<K extends keyof P>(name: K): Got<P[K]> {
    const of = this.files.pictures![name] as Files, get = (at: string) => {
      const p = this.pics.get(at);
      if (!p) throw new Error(`not loaded: ${brief(at)}`);
      return p;
    };
    return (typeof of === 'string' ? get(of) : of.map(get)) as Got<P[K]>;
  }
  /** The recordings of that name. One that is not there is left out, so a game can go on without sound. */
  sound(name: keyof S): AudioBuffer[] {
    return ([this.files.sounds![name]].flat() as string[]).flatMap((at) => this.takes.get(at) ?? []);
  }

  private async run(): Promise<void> {
    // It only reads recordings, so it needs no press, unlike the one that plays them.
    let ear: OfflineAudioContext | undefined;
    const wait = this.patience * 1000;
    for (let round = 0; ; round++) {
      const pictures = this.wanted.pictures.filter((at) => !this.pics.has(at)), sounds = this.wanted.sounds.filter((at) => !this.takes.has(at));
      if (!pictures.length && !sounds.length) return;
      if (round > AGAIN.length) throw new AssetsError(pictures, sounds);
      if (round) await new Promise((f) => setTimeout(f, AGAIN[round - 1] * 1000));
      const jobs = [
        ...pictures.map((at) => async () => { this.pics.set(at, await fetched(at, wait)); }),
        ...sounds.map((at) => async () => { const b = await bytes(at, wait); this.takes.set(at, await (ear ??= new OfflineAudioContext(1, 1, 48000)).decodeAudioData(b)); }),
      ];
      await Promise.all(Array.from({ length: LANES }, async () => {
        for (let job = jobs.shift(); job; job = jobs.shift()) {
          try { await job(); } catch { continue; /* In the next round, then. */ }
          this.tell(this.progress);
        }
      }));
    }
  }
}

/** An address may hold a whole file. */
const brief = (at: string): string => (at.length > 80 ? `${at.slice(0, 60)}…` : at);

/** A picture once it can be drawn. Not with `decode`, which refuses good pictures on some Androids. */
export const picture = (at: string, wait = 0): Promise<HTMLImageElement> => new Promise((done, fail) => {
  const i = new Image(), no = () => { clearTimeout(late); i.onload = i.onerror = null; i.removeAttribute('src'); fail(new Error(`no picture: ${brief(at)}`)); };
  const late = wait ? setTimeout(no, wait) : undefined;
  i.onload = () => { clearTimeout(late); done(i); };
  i.onerror = no;
  i.src = at;
});

/** Whether the rules of this site let a picture be fetched and drawn. Not known before the first one. */
let fetches: boolean | undefined;
/**
 * The same, but one that gets no answer is truly given up. An `Image` that is let go waits on in Safari and keeps its
 * connection, of which there are six for a server, so after a few of them nothing at all came through any more. Only
 * from the own site, as others need not allow it.
 */
async function fetched(at: string, wait: number): Promise<HTMLImageElement> {
  const u = new URL(at, document.baseURI);
  if (fetches === false || !/^http/.test(u.protocol) || u.origin !== location.origin) return picture(at, wait);
  let own = '';
  try {
    const r = await fetch(at, wait ? { signal: AbortSignal.timeout(wait) } : {});
    if (!r.ok) throw new Error(`no picture: ${brief(at)}`);
    own = URL.createObjectURL(await r.blob());
    const p = await picture(own, wait);
    fetches = true;
    return p;
  } catch (e) {
    if (own) URL.revokeObjectURL(own);
    // No answer, or a clear one. Anything else may be a rule against this way.
    if (fetches || !(own || e instanceof TypeError)) throw e;
    const p = await picture(at, wait);
    fetches = false;
    return p;
  }
}

/** A page opened from a file, or one with strict rules, may not `fetch` a `data:` address, so those are read here. */
export async function bytes(at: string, wait = 0): Promise<ArrayBuffer> {
  const m = /^data:[^,]*;base64,/.exec(at);
  if (!m) {
    const r = await fetch(at, wait ? { signal: AbortSignal.timeout(wait) } : {});
    if (!r.ok) throw new Error(`no file: ${brief(at)}`);
    return r.arrayBuffer();
  }
  const s = atob(at.slice(m[0].length)), b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b.buffer;
}
