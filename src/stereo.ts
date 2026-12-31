import type { Hiss, Note } from './synth';
import { Quiet } from './quiet';
import { air } from './synth';

/** How a sound reaches the player. `loud` is 0 to 1, `side` from -1 left to 1 right. */
export interface Heard {
  loud?: number; side?: number;
  /** What is above that many Hz does not get here: behind walls, or from far away. */
  dull?: number;
  /** Higher or lower, and faster or slower for a recording. */
  tune?: number;
  /** So many seconds later: sound takes its time. */
  wait?: number;
}

/**
 * Short sounds that come from somewhere: from the left or the right, near or far, and duller
 * behind a wall. For games in which the player listens for others; the rest needs only `Synth`.
 */
export class Stereo<N extends string> {
  private c: AudioContext | null = null;
  private quiet: Quiet | null = null;
  private out: GainNode | null = null;
  private air: AudioBuffer | null = null;
  private last = new Map<string, number>();
  private takes = new Map<N, AudioBuffer[]>();
  muted = false;

  /**
   * A sound is made of notes, or it is a recording, or several of which one is taken each time. Recordings
   * are addresses, `data:audio/mpeg;base64,…` too. The same sound is not played again within `gap` seconds.
   */
  constructor(private notes: Record<N, (Note | Hiss)[] | string | string[]>, private gap = 0.03, private volume = 0.8) {}

  /** Browsers only let sound begin from a press: call it in there. */
  wake(): void {
    if (!this.c) {
      try {
        const c = (this.c = new AudioContext());
        this.quiet = new Quiet(c);
        this.out = c.createGain();
        this.out.gain.value = this.muted ? 0 : this.volume;
        // Many at once are pressed together rather than torn.
        this.out.connect(c.createDynamicsCompressor()).connect(c.destination);
        this.air = air(c);
        for (const n of Object.keys(this.notes) as N[]) {
          const of = this.notes[n], files = typeof of === 'string' ? [of] : (of as unknown[]).every((f) => typeof f === 'string') ? (of as string[]) : [], all: AudioBuffer[] = [];
          if (files.length) this.takes.set(n, all);
          for (const f of files) void bytes(f).then((b) => c.decodeAudioData(b)).then((b) => { all.push(b); }).catch(() => { /* Without this one, then. */ });
        }
      } catch { return; }
    }
    this.quiet?.wake();
  }
  mute(on: boolean): void { this.muted = on; if (this.out) this.out.gain.value = on ? 0 : this.volume; }

  /** `loud` is 0 to 1, `side` from -1 left to 1 right, `wall` whether something stands between, `tune` makes it higher or lower. */
  play(name: N, loud = 1, side = 0, wall = false, tune = 1): void { this.hear(name, { loud, side, tune, dull: wall ? 900 : 20000 }); }
  /** The same for a wide world, in which sounds come late and dull from afar. */
  hear(name: N, { loud = 1, side = 0, dull = 20000, tune = 1, wait: late = 0 }: Heard = {}): void {
    const c = this.c;
    if (!c || this.muted || loud < 0.03) return;
    const now = c.currentTime + late, key = name + tune, takes = this.takes.get(name);
    if (Math.abs(now - (this.last.get(key) ?? -1)) < this.gap || (takes && !takes.length)) return;
    const take = takes?.[Math.floor(Math.random() * takes.length)], notes = take ? [] : (this.notes[name] ?? []) as (Note | Hiss)[];
    if (!this.quiet?.play(late + (take ? take.duration / tune : Math.max(0, ...notes.map((n) => n[3] + (n[5] ?? 0)))))) return;
    // Each tune is remembered by itself, and with ever new ones that would never end.
    if (this.last.size > 500) this.last.clear();
    this.last.set(key, now);
    const pan = c.createStereoPanner(), low = c.createBiquadFilter();
    pan.pan.value = Math.max(-0.9, Math.min(0.9, side));
    low.type = 'lowpass';
    low.frequency.value = Math.min(20000, dull);
    low.connect(pan).connect(this.out!);
    if (take) {
      const s = c.createBufferSource(), g = c.createGain();
      s.buffer = take;
      s.playbackRate.value = tune;
      g.gain.value = loud;
      s.connect(g).connect(low);
      s.start(now);
      return;
    }
    for (const [wave, from, to, secs, loudness, wait = 0] of notes) {
      const t = now + wait, g = c.createGain();
      g.gain.setValueAtTime(0.0001, c.currentTime);
      g.gain.setValueAtTime(loudness * loud, t);
      g.gain.exponentialRampToValueAtTime(0.0006, t + secs);
      g.connect(low);
      let s: AudioScheduledSourceNode;
      if (wave === 'hiss') {
        const b = c.createBufferSource(), f = c.createBiquadFilter();
        b.buffer = this.air;
        f.type = 'lowpass';
        f.frequency.setValueAtTime(from * tune, t);
        f.frequency.exponentialRampToValueAtTime(to, t + secs);
        b.connect(f).connect(g);
        s = b;
      } else {
        const o = c.createOscillator();
        o.type = wave;
        o.frequency.setValueAtTime(from * tune, t);
        o.frequency.exponentialRampToValueAtTime(Math.max(20, to * tune), t + secs);
        o.connect(g);
        s = o;
      }
      s.start(t);
      s.stop(t + secs);
    }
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
