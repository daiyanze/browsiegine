import type { Note } from './synth';

/** Like a `Note`, but rushing air instead of a tone, with everything above that many Hz taken away. */
export type Hiss = ['hiss', from: number, to: number, secs: number, loud: number, wait?: number];

/**
 * Short sounds that come from somewhere: from the left or the right, near or far, and duller
 * behind a wall. For games in which the player listens for others; the rest needs only `Synth`.
 */
export class Stereo<N extends string> {
  private c: AudioContext | null = null;
  private out: GainNode | null = null;
  private air: AudioBuffer | null = null;
  private last = new Map<string, number>();
  muted = false;

  /** The same sound is not played again within `gap` seconds. */
  constructor(private notes: Record<N, (Note | Hiss)[]>, private gap = 0.03, private volume = 0.8) {}

  /** Browsers only let sound begin from a press: call it in there. */
  wake(): void {
    if (!this.c) {
      try {
        const c = (this.c = new AudioContext());
        this.out = c.createGain();
        this.out.gain.value = this.muted ? 0 : this.volume;
        // Many at once are pressed together rather than torn.
        this.out.connect(c.createDynamicsCompressor()).connect(c.destination);
        this.air = c.createBuffer(1, c.sampleRate / 2, c.sampleRate);
        const d = this.air.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      } catch { return; }
    }
    if (this.c.state !== 'running') this.c.resume().catch(() => {});
  }
  mute(on: boolean): void { this.muted = on; if (this.out) this.out.gain.value = on ? 0 : this.volume; }

  /** `loud` is 0 to 1, `side` from -1 left to 1 right, `wall` whether something stands between, `tune` makes it higher or lower. */
  play(name: N, loud = 1, side = 0, wall = false, tune = 1): void {
    const c = this.c;
    if (!c || this.muted || c.state !== 'running' || loud < 0.03) return;
    const now = c.currentTime, key = name + tune;
    if (now - (this.last.get(key) ?? -1) < this.gap) return;
    this.last.set(key, now);
    const pan = c.createStereoPanner(), dull = c.createBiquadFilter();
    pan.pan.value = Math.max(-0.9, Math.min(0.9, side));
    dull.type = 'lowpass';
    dull.frequency.value = wall ? 900 : 20000;
    dull.connect(pan).connect(this.out!);
    for (const [wave, from, to, secs, loudness, wait = 0] of this.notes[name] ?? []) {
      const t = now + wait, g = c.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.setValueAtTime(loudness * loud, t);
      g.gain.exponentialRampToValueAtTime(0.0006, t + secs);
      g.connect(dull);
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
