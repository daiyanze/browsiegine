import { Capture, SenseError } from './sense';

/** The quietest and the loudest that make a difference, in decibels. */
const QUIET = -55;
const LOUD = -10;
/** The lowest and the highest note that is looked for, in Hz. */
const LOW = 70;
const HIGH = 1000;

/**
 * What the player says, sings or blows into the microphone, as something to play with. Nothing is
 * kept or sent. To talk with others use `Voice`.
 */
export class Mic {
  private c: AudioContext | null = null;
  private ear: AnalyserNode | null = null;
  private source: AudioNode | null = null;
  private wave = new Float32Array(2048);
  private held: Capture;

  /** `lost` runs when the microphone is pulled out or taken away, or cannot be had again after the page was out of sight. */
  constructor(lost: () => void = () => {}) {
    const gone = () => { this.still(); void this.c?.suspend().catch(() => {}); };
    this.held = new Capture('audioinput', { lost: () => { this.shut(); lost(); }, gone, back: () => { try { this.listen(); } catch { this.shut(); lost(); } } });
  }

  /**
   * Out of sight the microphone is closed, and opened again when the page is back: another `stream` then, and until
   * then it is not `live`. True keeps it open, such as for a recording.
   */
  get stays(): boolean { return this.held.stays; }
  set stays(on: boolean) { this.held.stays = on; }
  get live(): boolean { return !!this.ear; }
  /** For what the engine does not do, such as recording. */
  get stream(): MediaStream | null { return this.held.stream; }

  /**
   * Opens the microphone, for which the browser asks the player. Call it from a press. Called again with
   * the `id` of another one from `mics`, it changes to that. Throws a `SenseError`.
   */
  async open(id?: string): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) throw new SenseError('unsupported');
    // Made while the press still counts, or it would stay asleep.
    const c = (this.c ??= new AudioContext());
    void c.resume().catch(() => {});
    // The sound of the game itself should not count. The other two would take away blowing and make whispers loud.
    try { if (!(await this.held.open({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false, ...(id ? { deviceId: { exact: id } } : {}) } }))) return; } catch (e) { if (!this.live) this.rest(); throw e; }
    try { this.listen(); } catch { this.shut(); throw new SenseError('busy'); }
  }
  /** Closes the microphone, and the browser's sign for it goes out. */
  shut(): void { this.held.shut(); this.rest(); }
  /** The microphones of this device. Browsers only name them after `open`. */
  mics(): Promise<{ id: string; name: string }[]> { return this.held.list(); }

  /** How loud it is now, from 0 for a silent room to 1 for a shout or blowing right into it. Talking is about a half. */
  get level(): number {
    if (!this.hear()) return 0;
    let sum = 0;
    for (const v of this.wave) sum += v * v;
    return Math.max(0, Math.min(1, (10 * Math.log10(sum / this.wave.length + 1e-12) - QUIET) / (LOUD - QUIET)));
  }
  /** The note that is sung or hummed now, in Hz from 70 to 1000, or null when there is none. Ask once for every picture. */
  pitch(): number | null {
    if (this.level < 0.1) return null;
    // Half as many samples are fine enough, and four times as fast.
    const n = this.wave.length / 2, rate = this.c!.sampleRate / 2, w = new Float32Array(n);
    for (let i = 0; i < n; i++) w[i] = (this.wave[2 * i] + this.wave[2 * i + 1]) / 2;
    // How much the sound differs from itself a little later, against how much it does on average. One full wave later it hardly does.
    const first = Math.floor(rate / HIGH), last = Math.min(Math.ceil(rate / LOW), n >> 1), long = n - last - 1, off = new Float32Array(last + 2);
    let sum = 0;
    for (let t = 1; t <= last + 1; t++) {
      let d = 0;
      for (let i = 0; i < long; i++) { const x = w[i] - w[i + t]; d += x * x; }
      sum += d;
      off[t] = sum ? (d * t) / sum : 1;
    }
    for (let t = Math.max(2, first); t <= last; t++) {
      if (off[t] > 0.15 || off[t + 1] < off[t]) continue;
      // The true lowest point lies between two samples.
      const [a, b, c] = [off[t - 1], off[t], off[t + 1]], bend = a - 2 * b + c;
      return rate / (t + (bend > 0 ? (a - c) / 2 / bend : 0));
    }
    return null;
  }

  private listen(): void {
    const c = this.c!;
    this.source?.disconnect();
    this.source = c.createMediaStreamSource(this.held.stream!);
    this.ear = c.createAnalyser();
    this.ear.fftSize = this.wave.length;
    this.source.connect(this.ear);
  }
  private still(): void { this.source?.disconnect(); this.ear = this.source = null; }
  private hear(): boolean {
    if (!this.ear) return false;
    // A phone call puts it to sleep.
    if (this.c!.state !== 'running') { void this.c!.resume().catch(() => {}); return false; }
    this.ear.getFloatTimeDomainData(this.wave);
    return true;
  }
  private rest(): void {
    this.still();
    void this.c?.close().catch(() => {});
    this.c = null;
  }
}
