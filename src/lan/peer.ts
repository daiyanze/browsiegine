import { LanError } from './meet';

/** An address that only means something inside a local network. A `.local` name is how browsers hide one. */
export function isLocal(address: string): boolean {
  const a = address.toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];
  if (a.endsWith('.local')) return true;
  const v4 = /^(?:::ffff:)?(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(a);
  if (v4) { const [x, y] = [+v4[1], +v4[2]]; return x === 10 || x === 127 || (x === 172 && y >= 16 && y < 32) || (x === 192 && y === 168) || (x === 169 && y === 254); }
  return a === '::1' || /^f[cd][0-9a-f]{2}:/.test(a) || /^fe[89ab][0-9a-f]:/.test(a);
}
/** Whether a line that offers an address stays: found on the device itself, and local. */
export const stays = (line: string): boolean => {
  const p = line.replace(/^a=/, '').split(' ');
  return p[7] === 'host' && isLocal(p[4] ?? '');
};
export const strip = (sdp: string): string => sdp.split('\r\n').filter((l) => !l.startsWith('a=candidate:') || stays(l)).join('\r\n');

/** Looks once more at the way that was found. Browsers leave the address out where they hide it. */
export async function near(pc: RTCPeerConnection): Promise<boolean> {
  const all = new Map<string, Record<string, unknown>>();
  (await pc.getStats()).forEach((s) => all.set(s.id, s));
  for (const s of all.values()) if (s.type === 'candidate-pair' && s.state === 'succeeded' && s.nominated) {
    const to = all.get(String(s.remoteCandidateId));
    const address = to?.address ?? to?.ip;
    if (typeof address === 'string' && address && !isLocal(address)) return false;
  }
  return true;
}

export type Signal = { sdp?: { type: RTCSdpType; sdp: string }; ice?: RTCIceCandidateInit };

/** Whether the browser wants to be asked before a page reaches the local network, and what it was told. */
async function allowed(): Promise<PermissionStatus | null> {
  try { return await navigator.permissions.query({ name: 'local-network' as PermissionName }); } catch { return null; }
}

/** What a `Room` needs of a connection: a `Peer` to another device, or a `Wire` to a server. */
export interface Way {
  readonly ready: Promise<void>;
  heard: (data: string | ArrayBuffer, fast: boolean) => void;
  lost: () => void;
  shaky: (on: boolean) => void;
  offer(): Promise<void>;
  take(s: Signal): Promise<void>;
  send(data: string | ArrayBuffer, fast: boolean): void;
  close(): void;
}

/** One direct connection inside the local network: a line that loses nothing and one that never waits. */
export class Peer implements Way {
  private pc: RTCPeerConnection;
  private sure: RTCDataChannel;
  private quick: RTCDataChannel;
  private early: RTCIceCandidateInit[] = [];
  /** Own addresses that turned up before the description they belong to was sent. */
  private own: Signal[] = [];
  private told = false;
  private gone = false;
  /** Settles once both lines are open, or with the reason why they never will be. */
  readonly ready: Promise<void>;
  private stop!: (e: LanError) => void;
  heard: (data: string | ArrayBuffer, fast: boolean) => void = () => {};
  lost: () => void = () => {};
  /** While the network is away for a moment. */
  shaky: (on: boolean) => void = () => {};

  constructor(private tell: (s: Signal) => void) {
    if (typeof RTCPeerConnection === 'undefined') throw new LanError('unsupported');
    // No servers at all: there is no way to be found from, or to go through, another network.
    this.pc = new RTCPeerConnection({ iceServers: [] });
    this.sure = this.pc.createDataChannel('sure', { negotiated: true, id: 0 });
    this.quick = this.pc.createDataChannel('quick', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
    for (const c of [this.sure, this.quick]) {
      c.binaryType = 'arraybuffer';
      c.onmessage = (e) => { if (!this.gone) this.heard(e.data, c === this.quick); };
      c.onclose = () => this.end();
    }
    this.pc.onicecandidate = ({ candidate: c }) => { if (c?.candidate && stays(c.candidate)) { const s = { ice: c.toJSON() }; if (this.told) this.tell(s); else this.own.push(s); } };
    this.pc.onconnectionstatechange = () => {
      const s = this.pc.connectionState;
      if (s === 'failed' || s === 'closed') this.end();
      else this.shaky(s === 'disconnected');
    };
    this.ready = this.settle();
    this.ready.catch(() => {});
  }

  private async settle(): Promise<void> {
    const ask = allowed();
    let timer = 0;
    const failed = new Promise<never>((_, no) => {
      this.stop = no;
      const wait = (ms: number) => { clearTimeout(timer); timer = setTimeout(async () => no(new LanError((await ask)?.state === 'denied' ? 'blocked' : 'unreachable')), ms) as unknown as number; };
      wait(12000);
      void ask.then((p) => {
        if (!p) return;
        // Somebody may have to read a question first.
        if (p.state === 'prompt') wait(20000);
        p.onchange = () => { if (p.state === 'denied') no(new LanError('blocked')); else if (p.state === 'granted') wait(12000); };
      });
    });
    const open = (c: RTCDataChannel) => new Promise<void>((yes) => { if (c.readyState === 'open') yes(); else c.onopen = () => yes(); });
    try {
      await Promise.race([Promise.all([open(this.sure), open(this.quick)]), failed]);
      if (!(await near(this.pc))) throw new LanError('unreachable');
    } catch (e) { this.close(); throw e; }
    finally { clearTimeout(timer); void ask.then((p) => { if (p) p.onchange = null; }); }
  }

  async offer(): Promise<void> {
    await this.pc.setLocalDescription();
    const d = this.pc.localDescription!;
    this.tell({ sdp: { type: d.type, sdp: strip(d.sdp) } });
    this.told = true;
    for (const s of this.own.splice(0)) this.tell(s);
  }
  async take(s: Signal): Promise<void> {
    try {
      if (s.sdp) {
        await this.pc.setRemoteDescription({ type: s.sdp.type, sdp: strip(String(s.sdp.sdp)) });
        for (const c of this.early.splice(0)) await this.pc.addIceCandidate(c);
        if (s.sdp.type === 'offer') await this.offer();
      } else if (s.ice && stays(String(s.ice.candidate))) {
        if (this.pc.remoteDescription) await this.pc.addIceCandidate(s.ice); else this.early.push(s.ice);
      }
    } catch { this.stop(new LanError('unreachable')); }
  }

  send(data: string | ArrayBuffer, fast: boolean): void {
    const c = fast ? this.quick : this.sure;
    // What may be lost is better lost than late.
    if (this.gone || c.readyState !== 'open' || (fast && c.bufferedAmount > 65536)) return;
    try { c.send(data as string); } catch { /* It closed just now, or its queue is full. */ if (!fast) this.end(); }
  }
  private end(): void { if (this.gone) return; this.close(); this.lost(); }
  /** Ends it without calling `lost`. */
  close(): void {
    if (this.gone) return;
    this.gone = true;
    this.stop(new LanError('unreachable'));
    // What was said last still goes out.
    setTimeout(() => this.pc.close(), 200);
  }
}
