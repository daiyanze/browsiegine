import { Quiet } from './quiet';

/** Wave, from Hz, to Hz, seconds, loudness, and how many seconds later it begins. */
export type Note = [wave: OscillatorType, from: number, to: number, secs: number, loud: number, wait?: number];

/** Like a `Note`, but rushing air instead of a tone, with everything above that many Hz taken away. */
export type Hiss = ['hiss', from: number, to: number, secs: number, loud: number, wait?: number];

/** Half a second of rushing air. */
export function air(c: AudioContext): AudioBuffer {
  const b = c.createBuffer(1, c.sampleRate / 2, c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

/** Short sounds made on the spot, nothing to load. */
export class Synth<N extends string> {
  private c: AudioContext | null = null;
  private quiet: Quiet | null = null;
  private air: AudioBuffer | null = null;
  private last: Partial<Record<N, number>> = {};
  muted = false;
  /** How loud the player wants it, 0 to 1. `Settings` sets it; `muted` is for the game. */
  level = 1;

  /** A sound is one note or several. The same sound is not played again within `gap` seconds. `end` is how quiet it has become when it stops. */
  constructor(private notes: Record<N, Note | Hiss | (Note | Hiss)[]>, private gap = 0.045, private end = 0.0001) {}

  /** Browsers only let sound begin from a press: call it in there. */
  wake(): void {
    try { this.c ??= new AudioContext(); (this.quiet ??= new Quiet(this.c)).wake(); } catch { /* No sound, then. */ }
  }
  /** `loud` is 1 for what the player does or gets, less for the rest of the crowd. */
  play(name: N, loud = 1): void {
    const c = this.c;
    if (!c || this.muted || !this.level || c.currentTime - (this.last[name] ?? -1) < this.gap) return;
    const of = this.notes[name], notes = (Array.isArray(of[0]) ? of : [of]) as (Note | Hiss)[];
    if (!this.quiet!.play(Math.max(0, ...notes.map((n) => n[3] + (n[5] ?? 0))))) return;
    this.last[name] = c.currentTime;
    for (const n of notes) this.note(c, n, loud * this.level);
  }
  /** Gives the sound card back. For a game that ends while its page stays open; the next `wake` begins anew. */
  close(): void {
    this.quiet?.close();
    this.c = this.quiet = this.air = null;
    this.last = {};
  }
  private note(c: AudioContext, n: Note | Hiss, loud: number): void {
    if (n[0] === 'hiss') this.air ??= air(c);
    sing(c, c.destination, this.air, n, c.currentTime, loud, this.end);
  }
}

/** One note, begun at `at`. `soft` is how many seconds it takes to come up, so that a tone does not click. */
export function sing(c: BaseAudioContext, to: AudioNode, air: AudioBuffer | null, [wave, from, till, secs, loudness, wait = 0]: Note | Hiss, at: number, loud = 1, end = 0.0001, soft = 0): void {
  const t = at + wait, g = c.createGain();
  let s: AudioScheduledSourceNode;
  if (wave === 'hiss') {
    const b = c.createBufferSource();
    const f = c.createBiquadFilter();
    b.buffer = air;
    f.type = 'lowpass';
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(till, t + secs);
    b.connect(f).connect(g);
    s = b;
  } else {
    const o = c.createOscillator();
    o.type = wave;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(till, t + secs);
    o.connect(g);
    s = o;
  }
  g.gain.setValueAtTime(soft ? 0 : loudness * loud, t);
  if (soft) g.gain.linearRampToValueAtTime(loudness * loud, t + Math.min(soft, secs / 2));
  g.gain.exponentialRampToValueAtTime(end, t + secs);
  g.connect(to);
  s.start(t);
  s.stop(t + secs);
}
