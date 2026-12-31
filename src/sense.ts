export type NoSense =
  | 'denied' // The player, the browser, the system or the page around the game does not allow it.
  | 'none' // The device has no such thing.
  | 'busy' // It has one that cannot be used now. Another program may have it.
  | 'unsupported'; // The browser cannot do it, or the page was not opened over https.
/** Why a `Motion`, `Mic` or `Webcam` stays closed. A game should go on without it. */
export class SenseError extends Error {
  constructor(readonly why: NoSense) { super(why); this.name = 'SenseError'; }
}

/** One microphone or camera, held for `Mic` and `Webcam`. */
export class Capture {
  stream: MediaStream | null = null;
  private asked = 0;
  constructor(private kind: 'audioinput' | 'videoinput', private lost: () => void) {}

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
    // Pulled out, or taken away by the player. Stopping it ourselves does not come here.
    for (const t of stream.getTracks()) t.onended = () => { if (this.stream === stream) { this.shut(); this.lost(); } };
    return true;
  }
  shut(): void { this.asked++; this.drop(); }
  async list(): Promise<{ id: string; name: string }[]> {
    const all = (await navigator.mediaDevices?.enumerateDevices().catch(() => [])) ?? [];
    return all.filter((d) => d.kind === this.kind && d.deviceId).map((d) => ({ id: d.deviceId, name: d.label }));
  }
  private drop(): void { if (this.stream) stop(this.stream); this.stream = null; }
}
const stop = (s: MediaStream) => { for (const t of s.getTracks()) t.stop(); };
