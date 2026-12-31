import { near, type Signal, stays, strip } from './peer';
import type { Room } from './room';

export type NoMic =
  | 'denied' // The player, the browser or the system does not allow it.
  | 'none' // There is no microphone.
  | 'busy' // There is one, but it cannot be used now. Another program may have it.
  | 'unsupported'; // The browser cannot do it, or the page was not opened over https.
/** Why the microphone stays closed. The player still hears the others. */
export class MicError extends Error {
  constructor(readonly why: NoMic) { super(why); this.name = 'MicError'; }
}

export interface Speaker {
  id: number;
  /** Where this player is, or '' for nowhere. */
  channel: string;
  /** Whether the microphone is open and not muted. */
  mic: boolean;
  talking: boolean;
  /** Whether this device and that one are connected. Only those in the own channel ever are. */
  linked: boolean;
  /** How loud this player is here: 0 is silent, 1 as it came, 2 at most. */
  volume: number;
  /** Not heard here. The player does not learn of it. */
  muted: boolean;
}

/** Between two devices. `n` tells one call from the one before. */
type Word =
  | { t: 'hi' | 'at'; channel: string; mic: boolean }
  | { t: 'bye' }
  | { t: 'again'; n: number }
  | ({ t: 'call'; n: number } & Signal);
interface Call { n: number; pc: RTCPeerConnection; early: RTCIceCandidateInit[]; told: boolean; own: RTCIceCandidateInit[]; late: number; sound?: { el: HTMLAudioElement; source: AudioNode; ear: AnalyserNode } }
interface Other { is: Speaker; gain: GainNode; call: Call | null; until: number; tries: number; timer: number }

const LOUDEST = 2;
/** As loud as this counts as talking, and it goes on for as many milliseconds after. */
const TALK = 0.012;
const REST = 350;
const level = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(LOUDEST, v)) : 1);
const tidy = (channel: unknown) => String(channel ?? '').slice(0, 40);

/**
 * Players in one room who talk to each other. Everybody is connected straight to everybody in the same
 * channel, so what is said in one channel never reaches a device in another, not even that of the host.
 * It ends with the room.
 */
export class Voice {
  private c: AudioContext;
  private others = new Map<number, Other>();
  private mic: { stream: MediaStream; source: AudioNode } | null = null;
  /** What the microphone goes through, and what the others are sent. */
  private pre: GainNode;
  private ear: AnalyserNode;
  private out: MediaStreamAudioDestinationNode;
  private all: GainNode;
  private at: string;
  private hushed = false;
  private quiet = false;
  private loud = 1;
  private sent = 1;
  private until = 0;
  private talks = false;
  private asked = 0;
  private n = 0;
  private over = false;
  private timer: number;
  private heard = new Float32Array(1024);
  private listeners = new Set<() => void>();
  private unseat: () => void;

  /** Hears the others at once. The microphone stays closed until `open`. One room has one `Voice`. */
  constructor(private room: Room, channel = 'all') {
    this.at = tidy(channel);
    const c = (this.c = new AudioContext({ latencyHint: 'interactive' }));
    this.pre = c.createGain();
    this.ear = c.createAnalyser();
    this.ear.fftSize = 1024;
    this.out = c.createMediaStreamDestination();
    this.out.channelCount = 1;
    this.pre.connect(this.ear);
    this.pre.connect(this.out);
    this.all = c.createGain();
    this.all.connect(c.destination);
    this.timer = setInterval(() => this.listen(), 100) as unknown as number;
    for (const e of ['pointerup', 'keydown']) addEventListener(e, this.wake, true);
    this.wake();
    const seats = room.on('seats', (seats) => { 
      for (const [id, o] of [...this.others]) {
        const seat = seats.find((s) => s.id === id);
        if (!seat) this.forget(id);
        // It may come back, and then it says where it is. How loud it is here stays as it was.
        else if (seat.gone && o.is.channel) { o.is.channel = ''; o.is.mic = false; this.link(o); this.changed(); }
      }
    });
    // What was said on the way to a host that was gone did not arrive.
    const host = room.on('host', () => this.tell('at'));
    // The others have hung up meanwhile.
    const link = room.on('link', (up) => { if (!up) return; for (const o of this.others.values()) { this.hang(o); o.tries = 0; } this.tell('hi'); this.changed(); });
    this.unseat = () => { seats(); host(); link(); };
    room.answer('call', { heard: (from, word) => this.hear(from, word), over: () => this.close() });
    if (room.closed) this.close(); else this.tell('hi');
  }

  // ---- the own side ----
  /** Whom this player talks with and hears. '' is nobody. */
  get channel(): string { return this.at; }
  set channel(name: string) {
    const to = tidy(name);
    if (this.over || to === this.at) return;
    this.at = to;
    this.tell('at');
    for (const o of this.others.values()) this.link(o);
    this.changed();
  }
  /** Whether the microphone is open, muted or not. */
  get live(): boolean { return !!this.mic; }
  /** Mutes the microphone. Silence is sent instead. For a key to talk with, set it to false while the key is down. */
  get muted(): boolean { return this.hushed; }
  set muted(on: boolean) {
    if (this.hushed === !!on) return;
    this.hushed = !!on;
    this.hush();
    if (this.mic) this.tell('at');
    this.changed();
  }
  /** How loud the own voice is sent: 0 is silent, 1 as it is, 2 at most. */
  get gain(): number { return this.sent; }
  set gain(v: number) { this.pre.gain.value = this.sent = level(v); this.changed(); }
  /** Whether the own voice is being sent and loud enough to be heard. */
  get talking(): boolean { return this.talks; }

  /**
   * Opens the microphone, for which the browser asks the player. Call it from a press. Called again with
   * the `id` of another one from `mics`, it changes to that. Throws a `MicError`.
   */
  async open(id?: string): Promise<void> {
    this.wake();
    if (!navigator.mediaDevices?.getUserMedia) throw new MicError('unsupported');
    if (this.over) return;
    const mine = ++this.asked;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(id ? { deviceId: { exact: id } } : {}) } });
    } catch (e) {
      const name = (e as Error)?.name;
      throw new MicError(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'none' : 'busy');
    }
    // It was closed, or asked for once more, while the player read the question.
    if (this.over || mine !== this.asked) { for (const t of stream.getTracks()) t.stop(); return; }
    this.drop();
    let source: AudioNode;
    try { source = this.c.createMediaStreamSource(stream); } catch { for (const t of stream.getTracks()) t.stop(); this.shown(); throw new MicError('busy'); }
    source.connect(this.pre);
    this.mic = { stream, source };
    // Pulled out, or taken away by the player.
    for (const t of stream.getTracks()) t.onended = () => { if (this.mic?.stream === stream) this.shut(); };
    this.hush();
    this.shown();
  }
  /** Closes the microphone, and the browser's sign for it goes out. The others can still be heard. */
  shut(): void { this.asked++; if (this.mic) { this.drop(); this.shown(); } }
  /** The microphones of this device. Browsers only name them after `open`. */
  async mics(): Promise<{ id: string; name: string }[]> {
    const all = (await navigator.mediaDevices?.enumerateDevices().catch(() => [])) ?? [];
    return all.filter((d) => d.kind === 'audioinput' && d.deviceId).map((d) => ({ id: d.deviceId, name: d.label }));
  }

  // ---- the others ----
  /** Everybody else in the room who has a `Voice`, in any channel. */
  get speakers(): readonly Speaker[] { return [...this.others.values()].map((o) => o.is).sort((a, b) => a.id - b.id); }
  /** How loud all the others are together: 0 is silent, 1 as they came, 2 at most. */
  get volume(): number { return this.loud; }
  set volume(v: number) { this.loud = level(v); this.balance(); this.changed(); }
  /** Hears nobody. The microphone is not touched. */
  get deaf(): boolean { return this.quiet; }
  set deaf(on: boolean) { this.quiet = !!on; this.balance(); this.changed(); }
  /** One player, only on this device. It is forgotten when the player leaves. */
  adjust(id: number, to: { volume?: number; muted?: boolean }): void {
    const o = this.others.get(id);
    if (!o) return;
    if (to.volume !== undefined) o.is.volume = level(to.volume);
    if (to.muted !== undefined) o.is.muted = to.muted;
    o.gain.gain.value = o.is.muted ? 0 : o.is.volume;
    this.changed();
  }

  /** Called whenever anything here is different, such as who is talking. Returns what stops it again. */
  on(what: 'change', fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  /** Browsers only let sound begin from a press. The next one anywhere on the page does it by itself. */
  wake = (): void => { if (!this.over && this.c.state !== 'running') void this.c.resume().catch(() => {}); };
  /** Leaves the talk, but not the room. */
  close(): void {
    if (this.over) return;
    this.tell('bye');
    this.over = true;
    this.asked++;
    this.unseat();
    this.room.answer('call', null);
    clearInterval(this.timer);
    for (const e of ['pointerup', 'keydown']) removeEventListener(e, this.wake, true);
    for (const id of [...this.others.keys()]) this.forget(id);
    this.drop();
    this.talks = false;
    void this.c.close().catch(() => {});
    this.changed();
    this.listeners.clear();
  }

  private changed(): void { for (const fn of [...this.listeners]) fn(); }
  private balance(): void { this.all.gain.value = this.quiet ? 0 : this.loud; }
  private hush(): void { for (const t of this.mic?.stream.getTracks() ?? []) t.enabled = !this.hushed; }
  private drop(): void {
    this.mic?.source.disconnect();
    for (const t of this.mic?.stream.getTracks() ?? []) { t.onended = null; t.stop(); }
    this.mic = null;
  }
  private shown(): void { this.tell('at'); this.changed(); }
  private tell(t: 'hi' | 'at' | 'bye', to?: number): void {
    if (!this.over) this.room.call('call', t === 'bye' ? { t } : { t, channel: this.at, mic: !!this.mic && !this.hushed }, to);
  }

  /** Looks who is talking. */
  private listen(): void {
    const now = performance.now();
    const loud = (ear: AnalyserNode) => { ear.getFloatTimeDomainData(this.heard); let sum = 0; for (const v of this.heard) sum += v * v; return Math.sqrt(sum / this.heard.length) > TALK; };
    let news = false;
    if (this.mic && !this.hushed && loud(this.ear)) this.until = now + REST;
    const talks = !!this.mic && !this.hushed && now < this.until;
    if (talks !== this.talks) { this.talks = talks; news = true; }
    for (const o of this.others.values()) {
      const ear = o.call?.sound?.ear;
      if (ear && loud(ear)) o.until = now + REST;
      const on = !!ear && o.is.mic && now < o.until;
      if (on !== o.is.talking) { o.is.talking = on; news = true; }
    }
    if (news) this.changed();
  }

  // ---- connecting ----
  private hear(from: number, w: Word): void {
    if (this.over || !w || from === this.room.me || !this.room.seats.some((s) => s.id === from)) return;
    if (w.t === 'bye') { if (this.others.has(from)) { this.forget(from); this.changed(); } return; }
    if (w.t === 'hi' || w.t === 'at') {
      let o = this.others.get(from);
      if (!o) {
        const gain = this.c.createGain();
        gain.connect(this.all);
        o = { is: { id: from, channel: '', mic: false, talking: false, linked: false, volume: 1, muted: false }, gain, call: null, until: 0, tries: 0, timer: 0 };
        this.others.set(from, o);
      }
      // Somebody who begins anew knows nothing of an old call.
      if (w.t === 'hi') { this.hang(o); this.tell('at', from); }
      o.is.channel = tidy(w.channel);
      o.is.mic = w.mic === true;
      this.link(o);
      this.changed();
      return;
    }
    const o = this.others.get(from);
    if (!o || !this.near(o)) return;
    if (w.t === 'again') { if (this.leads(o) && o.call?.n === w.n) this.retry(o); return; }
    if (w.t !== 'call') return;
    if (w.sdp?.type === 'offer' && !this.leads(o)) { this.hang(o); this.dial(o, w.n); }
    if (o.call && o.call.n === w.n) void this.take(o, o.call, w);
  }
  private near(o: Other): boolean { return !!this.at && o.is.channel === this.at; }
  /** Of two devices, always the same one calls. */
  private leads(o: Other): boolean { return this.room.me < o.is.id; }

  /** Calls or hangs up, as the channels say. */
  private link(o: Other): void {
    if (!this.near(o)) { this.hang(o); o.tries = 0; return; }
    if (o.call || o.timer || !this.leads(o)) return;
    const call = this.dial(o, ++this.n);
    if (call) void this.describe(o, call).catch(() => this.broke(o, call));
  }
  private dial(o: Other, n: number): Call | null {
    let pc: RTCPeerConnection;
    // As in `Peer`: no servers, so there is no way into another network.
    try { pc = new RTCPeerConnection({ iceServers: [] }); } catch { return null; }
    const call: Call = (o.call = { n, pc, early: [], told: false, own: [], late: 0 });
    call.late = setTimeout(() => this.broke(o, call), 15000) as unknown as number;
    if (this.leads(o)) pc.addTransceiver(this.out.stream.getAudioTracks()[0], { direction: 'sendrecv', streams: [this.out.stream] });
    pc.onicecandidate = ({ candidate: c }) => { if (c?.candidate && stays(c.candidate)) { if (call.told) this.room.call('call', { t: 'call', n, ice: c.toJSON() }, o.is.id); else call.own.push(c.toJSON()); } };
    pc.ontrack = ({ track }) => {
      if (o.call !== call || call.sound) return;
      const stream = new MediaStream([track]);
      // Chrome only hands on what comes in when an element plays it too.
      const el = new Audio();
      el.muted = true;
      el.srcObject = stream;
      void el.play().catch(() => {});
      const source = this.c.createMediaStreamSource(stream), ear = this.c.createAnalyser();
      ear.fftSize = 1024;
      source.connect(ear);
      source.connect(o.gain);
      call.sound = { el, source, ear };
    };
    pc.onconnectionstatechange = async () => {
      if (o.call !== call) return;
      const s = pc.connectionState;
      if (s === 'failed') return this.broke(o, call);
      if (s === 'connected') {
        clearTimeout(call.late);
        if (!(await near(pc).catch(() => true))) { if (o.call === call) this.hang(o); return; }
        if (o.call !== call) return;
        o.tries = 0;
      }
      const on = pc.connectionState === 'connected';
      if (o.is.linked !== on) { o.is.linked = on; this.changed(); }
    };
    return call;
  }
  private async describe(o: Other, call: Call): Promise<void> {
    await call.pc.setLocalDescription();
    if (o.call !== call) return;
    const d = call.pc.localDescription!;
    this.room.call('call', { t: 'call', n: call.n, sdp: { type: d.type, sdp: strip(d.sdp) } }, o.is.id);
    call.told = true;
    for (const ice of call.own.splice(0)) this.room.call('call', { t: 'call', n: call.n, ice }, o.is.id);
  }
  private async take(o: Other, call: Call, s: Signal): Promise<void> {
    const { pc } = call;
    try {
      if (s.sdp) {
        await pc.setRemoteDescription({ type: s.sdp.type, sdp: strip(String(s.sdp.sdp)) });
        for (const c of call.early.splice(0)) await pc.addIceCandidate(c);
        if (s.sdp.type === 'offer') {
          const t = pc.getTransceivers()[0];
          t.direction = 'sendrecv';
          await t.sender.replaceTrack(this.out.stream.getAudioTracks()[0]);
          await this.describe(o, call);
        }
      } else if (s.ice && stays(String(s.ice.candidate))) {
        if (pc.remoteDescription) await pc.addIceCandidate(s.ice); else call.early.push(s.ice);
      }
    } catch { if (o.call === call) this.broke(o, call); }
  }
  private broke(o: Other, call: Call): void {
    if (o.call !== call) return;
    if (this.leads(o)) this.retry(o);
    else { this.room.call('call', { t: 'again', n: call.n }, o.is.id); this.hang(o); }
    this.changed();
  }
  /** Once more, after a while that gets longer. */
  private retry(o: Other): void {
    this.hang(o);
    o.timer = setTimeout(() => { o.timer = 0; this.link(o); }, Math.min(15000, 500 * 2 ** o.tries++)) as unknown as number;
  }
  private hang(o: Other): void {
    clearTimeout(o.timer);
    o.timer = 0;
    o.until = 0;
    o.is.linked = o.is.talking = false;
    const call = o.call;
    if (!call) return;
    o.call = null;
    clearTimeout(call.late);
    call.sound?.source.disconnect();
    if (call.sound) call.sound.el.srcObject = null;
    call.pc.close();
  }
  private forget(id: number): void {
    const o = this.others.get(id);
    if (!o) return;
    this.others.delete(id);
    this.hang(o);
    o.gain.disconnect();
  }
}
