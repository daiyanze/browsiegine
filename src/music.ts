import type { Hiss, Note } from './synth';
import { air, sing } from './synth';

/** A recording that goes round: an address, `data:audio/wav;base64,…` too, or one that is loaded already. Of a list the first is taken. */
type Recording = string | AudioBuffer | readonly AudioBuffer[];
/** A recording of which only a part goes round, in seconds. What lies before `from` is heard once, as an opening. */
export interface Looped { file: Recording; from?: number; to?: number }
/**
 * Music made on the spot. `beat` is asked for every beat a little ahead, counted from 0, `secs` seconds apart, and gives
 * the notes that begin with it. For anything else it may play into `out` itself, at the time `at`.
 */
export interface Tune { secs: number; beat(n: number, at: number, out: GainNode): readonly (Note | Hiss)[] | void }
/** Sound that simply goes on, such as wind or a crowd: starts what it needs, connects it to `out`, and gives back what stops it. */
export type Live = (out: GainNode) => () => void;
export type Track = Recording | Looped | Tune | Live;

/** How far ahead a tune is laid out, so that a picture that takes long does not tear it. */
const AHEAD = 0.5;

/** What is heard of one track. It keeps its own fade, because browsers do not agree on how to ask for one that is under way. */
interface Voice<N> { name: N; out: GainNode; stop: () => void; tune?: Tune; next: number; n: number; from: number; to: number; at: number; secs: number }

/**
 * The music behind a game: one track at a time, over and over, that fades into the next one. It rests while the
 * player looks at another tab and then goes on from the same place. For short sounds see `Synth` and `Clips`.
 */
export class Music<N extends string> {
  private c: AudioContext | null = null;
  private out!: GainNode;
  private air: AudioBuffer | null = null;
  private voices: Voice<N>[] = [];
  private read = new Map<string, Promise<AudioBuffer>>();
  private want: N | null = null;
  private fade = 0;
  /** Whether the wanted track is still to begin, and whether it is being read. */
  private due = false;
  private reading = false;
  private timer: ReturnType<typeof setInterval> | undefined;
  private rest: ReturnType<typeof setTimeout> | undefined;
  private held = false;
  private quiet = false;
  private loud: number;

  /** `volume` is 0 to 1. */
  constructor(private tracks: Record<N, Track>, volume = 0.6) { this.loud = volume; }

  /** The track that was asked for last, or null. */
  get now(): N | null { return this.want; }
  get volume(): number { return this.loud; }
  /** May be set for every picture: it glides there. */
  set volume(v: number) { if (v !== this.loud) { this.loud = v; this.level(); } }
  get muted(): boolean { return this.quiet; }
  set muted(on: boolean) { if (on !== this.quiet) { this.quiet = on; this.level(); } }

  /** Browsers only let sound begin from a press: call it in there. What was asked for before begins then. */
  wake(): void {
    try {
      if (!this.c) {
        const c = (this.c = new AudioContext());
        this.out = c.createGain();
        this.out.gain.value = 0;
        this.out.connect(c.destination);
        document.addEventListener('visibilitychange', this.seen);
        this.due = this.want !== null;
      }
    } catch { return; /* No music, then. */ }
    this.run();
  }
  /**
   * Fades over to that track within so many seconds and plays it over and over. Asked for again while it plays, it
   * just goes on. A recording that is not here yet is read first, and what played before goes on until then.
   */
  play(name: N, fade = 1): void {
    if (name === this.want) return;
    this.want = name;
    this.fade = fade;
    this.due = true;
    this.run();
  }
  /** Fades out and forgets the place. */
  stop(fade = 1): void {
    this.want = null;
    this.due = this.reading = false;
    for (const v of this.voices) this.slide(v, 0, fade);
  }
  /** Rests, for a pause, or goes on from the same place. */
  hold(on: boolean): void { if (on !== this.held) { this.held = on; this.run(); } }
  /** Gives the sound card back. The next `wake` begins the same track anew, unless it was stopped. */
  close(): void {
    clearInterval(this.timer);
    clearTimeout(this.rest);
    document.removeEventListener('visibilitychange', this.seen);
    for (const v of this.voices) v.stop();
    this.c?.close().catch(() => {});
    this.c = this.air = null;
    this.voices = [];
    this.timer = undefined;
    this.reading = false;
    this.read.clear();
  }

  private seen = (): void => this.run();
  private level(): void {
    if (!this.c) return;
    const g = this.out.gain, t = this.c.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(this.quiet || this.held ? 0 : this.loud, t, this.held ? 0.015 : 0.05);
  }
  /** Lets the clock of the sound card go or rest, which holds everything on it. */
  private run(): void {
    const c = this.c;
    if (!c) return;
    clearTimeout(this.rest);
    this.level();
    if (document.hidden || this.held) {
      clearInterval(this.timer);
      this.timer = undefined;
      const rest = () => { c.suspend().catch(() => {}); };
      // A page out of sight may be stopped at any moment; in sight there is time to go quiet without a click.
      if (document.hidden) rest(); else this.rest = setTimeout(rest, 80);
      return;
    }
    c.resume().catch(() => {});
    this.timer ??= setInterval(() => { this.tick(); this.idle(); }, 100);
    this.tick();
  }
  private tick(): void {
    const c = this.c!, t = c.currentTime;
    if (this.due) this.begin(c);
    this.voices = this.voices.filter((v) => {
      if (!v.to && t >= v.at + v.secs) { v.stop(); v.out.disconnect(); return false; }
      if (v.tune) {
        // The page was busy for long: no need to catch up.
        if (v.next < t) v.next = t + 0.05;
        for (; v.next < t + AHEAD; v.next += Math.max(0.02, v.tune.secs)) for (const n of v.tune.beat(v.n++, v.next, v.out) ?? []) {
          if (n[0] === 'hiss') this.air ??= air(c);
          sing(c, v.out, this.air, n, v.next, 1, 0.0001, 0.012);
        }
      }
      return true;
    });
  }
  /** Nothing to play: the sound card may rest. Never at once in a press, which on a phone has to be seen to wake it. */
  private idle(): void {
    if (!this.voices.length && !this.due && !this.reading) {
      clearInterval(this.timer);
      this.timer = undefined;
      this.c!.suspend().catch(() => {});
    }
  }
  private begin(c: AudioContext): void {
    const name = this.want!, track = this.tracks[name], old = this.voices.find((v) => v.name === name);
    this.due = this.reading = false;
    // Still fading out: it comes back.
    if (old) return this.only(old);
    if (typeof track === 'function') return this.start(name, track);
    if (typeof track === 'object' && 'beat' in track) return this.start(name, () => () => {}, track);
    const { file, from = 0, to = 0 }: Looped = typeof track === 'object' && 'file' in track ? track : { file: track };
    const go = (b: AudioBuffer | undefined) => {
      if (!b) return this.only();
      this.start(name, (out) => {
        const s = c.createBufferSource();
        s.buffer = b;
        s.loop = true;
        s.loopStart = from;
        s.loopEnd = to || b.duration;
        s.connect(out);
        s.start();
        return () => s.stop();
      });
    };
    if (typeof file !== 'string') return go(Array.isArray(file) ? file[0] : file as AudioBuffer);
    this.reading = true;
    let got = this.read.get(file);
    if (!got) this.read.set(file, (got = bytes(file).then((b) => c.decodeAudioData(b))));
    const here = (b?: AudioBuffer) => {
      // Meanwhile something else may be wanted, or this may have been stopped and asked for again.
      if (this.c !== c || this.want !== name || !this.reading) return;
      this.reading = false;
      go(b);
    };
    got.then(here, () => { this.read.delete(file); here(); });
  }
  private start(name: N, live: Live, tune?: Tune): void {
    const c = this.c!, out = c.createGain();
    out.gain.value = 0;
    out.connect(this.out);
    const v: Voice<N> = { name, out, stop: live(out), tune, next: c.currentTime + 0.05, n: 0, from: 0, to: 0, at: 0, secs: 0 };
    this.voices.push(v);
    this.only(v);
  }
  /** Fades this one in and all others out. */
  private only(on?: Voice<N>): void { for (const v of this.voices) this.slide(v, v === on ? 1 : 0, this.fade); }
  private slide(v: Voice<N>, to: number, secs: number): void {
    const t = this.c!.currentTime, g = v.out.gain;
    // On its way out already: a second call does not make it longer.
    if (!to && !v.to && v.secs) secs = Math.min(secs, Math.max(0, v.at + v.secs - t));
    v.from += (v.to - v.from) * (v.secs ? Math.min(1, (t - v.at) / v.secs) : 1);
    Object.assign(v, { to, at: t, secs: Math.max(0.02, secs) });
    g.cancelScheduledValues(t);
    g.setValueAtTime(v.from, t);
    g.linearRampToValueAtTime(to, t + v.secs);
  }
}

/** A page opened from a file, or one with strict rules, may not `fetch` a `data:` address, so those are read here. */
async function bytes(at: string): Promise<ArrayBuffer> {
  const m = /^data:[^,]*;base64,/.exec(at);
  if (!m) return (await fetch(at)).arrayBuffer();
  const s = atob(at.slice(m[0].length)), b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b.buffer;
}
