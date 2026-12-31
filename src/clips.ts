import { Quiet } from './quiet';
import { bytes } from './assets';

/** Short recordings: a click, a knock, a step. For tones made on the spot see `Synth`. */
export class Clips<N extends string> {
  private c: AudioContext | null = null;
  private quiet: Quiet | null = null;
  private ready: Partial<Record<N, AudioBuffer[]>> = {};
  private last: Partial<Record<N, number>> = {};
  muted = false;
  /** How loud the player wants it, 0 to 1. `Settings` sets it; `muted` is for the game. */
  level = 1;

  /**
   * Each sound is one recording or several, of which one is taken each time, as addresses such as
   * `data:audio/wav;base64,…`, or as what `sound` of `Assets` gives. WAV begins at once; MP3 begins a little late. The same sound is not played again within `gap` seconds.
   */
  constructor(private files: Record<N, string | AudioBuffer | (string | AudioBuffer)[]>, private gap = 0.02) {}

  /** Browsers only let sound begin from a press: call it in there. The first time it reads the recordings. */
  wake(): void {
    try {
      if (!this.c) {
        const c = (this.c = new AudioContext());
        this.quiet = new Quiet(c);
        for (const n of Object.keys(this.files) as N[]) {
          const all: AudioBuffer[] = (this.ready[n] = []);
          for (const f of [this.files[n]].flat() as (string | AudioBuffer)[]) if (typeof f !== 'string') all.push(f); else void bytes(f).then((b) => c.decodeAudioData(b)).then((b) => { all.push(b); }).catch(() => { /* Without this one, then. */ });
        }
      }
      this.quiet!.wake();
    } catch { /* No sound, then. */ }
  }
  /**
   * `loud` is 0 to 1. What is struck gently also sounds duller, so quiet ones lose their upper end;
   * `rate` plays it faster and higher or slower and lower. Each time is a little different by itself.
   */
  play(name: N, loud = 1, rate = 1): void {
    const c = this.c, all = this.ready[name];
    if (!c || this.muted || !this.level || !all?.length || loud <= 0 || c.currentTime - (this.last[name] ?? -1) < this.gap) return;
    const take = all[Math.floor(Math.random() * all.length)], fast = rate * (0.96 + Math.random() * 0.08);
    if (!this.quiet!.play(take.duration / fast)) return;
    this.last[name] = c.currentTime;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = take;
    s.playbackRate.value = fast;
    f.type = 'lowpass';
    f.frequency.value = Math.min(c.sampleRate / 2, 1800 + 18000 * Math.min(1, loud));
    g.gain.value = Math.min(1, loud) * this.level;
    s.connect(f).connect(g).connect(c.destination);
    s.start();
  }
  /** Gives the sound card back. The next `wake` begins anew. */
  close(): void { this.quiet?.close(); this.c = this.quiet = null; this.ready = {}; this.last = {}; }
}
