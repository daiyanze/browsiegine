import { away, onAway } from './away';

export type NoSense =
  | 'denied' // The player, the browser, the system or the page around the game does not allow it.
  | 'none' // The device has no such thing.
  | 'busy' // It has one that cannot be used now. Another program may have it.
  | 'unsupported'; // The browser cannot do it, or the page was not opened over https.
/** Why a `Motion`, `Mic` or `Webcam` stays closed. A game should go on without it. */
export class SenseError extends Error {
  constructor(readonly why: NoSense) { super(why); this.name = 'SenseError'; }
}

/**
 * One microphone or camera, held for `Mic` and `Webcam`. It is let go while the page is out of sight, and had again
 * when that is back: `gone` runs then, and `back` once it is here again.
 */
export class Capture {
  stream: MediaStream | null = null;
  /** Keeps it out of sight too. */
  stays = false;
  private asked = 0;
  /** What was opened last, until it is shut, and whether it was let go for now. */
  private want: MediaStreamConstraints | null = null;
  private rests = false;
  private unhear: (() => void) | null = null;
  constructor(private kind: 'audioinput' | 'videoinput', private on: { lost(): void; gone(): void; back(): void }) {}

  /** False when it was shut, or asked for once more, while the player read the question. */
  async open(want: MediaStreamConstraints): Promise<boolean> {
    if (!navigator.mediaDevices?.getUserMedia) throw new SenseError('unsupported');
    const mine = ++this.asked;
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia(want); } catch (e) {
      const name = (e as Error)?.name;
      throw new SenseError(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'none' : name === 'NotSupportedError' ? 'unsupported' : 'busy');
    }
    if (mine !== this.asked) { stop(stream); return false; }
    this.drop();
    this.stream = stream;
    this.want = want;
    this.rests = false;
    this.unhear ??= onAway(this.look);
    // The page went away while the player was asked. Whoever opened it first puts it to use.
    if (away()) setTimeout(this.look);
    // Pulled out, or taken away by the player. Stopping it ourselves does not come here.
    for (const t of stream.getTracks()) t.onended = () => { if (this.stream === stream) { this.shut(); this.on.lost(); } };
    return true;
  }
  shut(): void { this.asked++; this.want = null; this.rests = false; this.unhear?.(); this.unhear = null; this.drop(); }
  private look = (): void => {
    const { want } = this;
    if (!want) return;
    if (away()) {
      // It may also be on its way back.
      if (this.stays || !(this.stream || this.rests)) return;
      this.asked++;
      this.rests = true;
      this.drop();
      this.on.gone();
    } else if (this.rests) void this.open(want).then((here) => { if (here) this.on.back(); }, () => { if (this.want === want && this.rests && !away()) { this.shut(); this.on.lost(); } });
  };
  async list(): Promise<{ id: string; name: string }[]> {
    const all = (await navigator.mediaDevices?.enumerateDevices().catch(() => [])) ?? [];
    return all.filter((d) => d.kind === this.kind && d.deviceId).map((d) => ({ id: d.deviceId, name: d.label }));
  }
  private drop(): void { if (this.stream) stop(this.stream); this.stream = null; }
}
const stop = (s: MediaStream) => { for (const t of s.getTracks()) t.stop(); };
