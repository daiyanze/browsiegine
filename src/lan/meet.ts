/** How a host and its guests find each other before they are connected. Games may bring their own. */
export interface Meet {
  /** Opens a room. `again` is a code this host had before and would like to keep. */
  open(on: HostSide, again?: string): Promise<{ code: string; tell(guest: number, data: unknown): void; close(): void }>;
  join(code: string, on: GuestSide): Promise<{ tell(data: unknown): void; close(): void }>;
}
export interface HostSide { heard(guest: number, data: unknown): void; lost(): void }
export interface GuestSide { heard(data: unknown): void; lost(): void }

/** Why playing together does not work. The game puts it into words. */
export type Why =
  | 'solo' // The game said that this round cannot be shared; the message says why.
  | 'unsupported' // This browser cannot connect to others.
  | 'offline' // The meeting service does not answer.
  | 'unknown' // There is no room with this code.
  | 'full' | 'closed' // No seat left, or the round has begun.
  | 'game' | 'version' // The room plays something else, or another version of it.
  | 'blocked' // The player or the browser does not allow connections in the local network.
  | 'hostblocked' // The same, on the device of the host.
  | 'unreachable'; // Not on the same network, or the network keeps devices apart.
export class LanError extends Error {
  constructor(readonly why: Why, text: string = why) { super(text); this.name = 'LanError'; }
}

const CODE = /^[A-Z0-9]{4,8}$/;
/** A code as somebody typed it, or '' if it cannot be one. */
export function tidy(code: string): string {
  const c = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return CODE.test(c) ? c : '';
}

const key = (): string => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

/** The small service in `services/meet`. It only passes on what is needed to connect. */
export function meet(url: string): Meet {
  const base = url.replace(/^http/, 'ws').replace(/\/+$/, '');
  // Shown again, it gives this host its room back even if the service has not noticed that it was away.
  const mine = key();
  const dial = (path: string, first: string, heard: (m: Record<string, unknown>) => void, lost: () => void) =>
    new Promise<{ ws: WebSocket; hello: Record<string, unknown> }>((done, fail) => {
      let ws: WebSocket;
      try { ws = new WebSocket(base + path); } catch { fail(new LanError('offline')); return; }
      let up = false;
      const late = setTimeout(() => { fail(new LanError('offline')); ws.close(); }, 10000);
      ws.onmessage = (e) => {
        let m: Record<string, unknown>;
        try { m = JSON.parse(String(e.data)); } catch { return; }
        if (up) heard(m);
        else if (m.t === first) { up = true; clearTimeout(late); done({ ws, hello: m }); }
        else if (m.t === 'no') { clearTimeout(late); fail(new LanError(m.why === 'unknown' || m.why === 'full' ? m.why : 'offline')); }
      };
      ws.onclose = ws.onerror = () => { clearTimeout(late); if (up) { up = false; lost(); } else fail(new LanError('offline')); };
    });
  const put = (ws: WebSocket, m: unknown) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); };
  const shut = (ws: WebSocket) => { ws.onclose = ws.onerror = ws.onmessage = null; ws.close(); };
  return {
    async open(on, again) {
      let alive: ReturnType<typeof setInterval> | undefined;
      const { ws, hello } = await dial(`/open?key=${mine}${again ? `&code=${again}` : ''}`, 'code', (m) => { if (m.t === 'msg') on.heard(Number(m.id), m.data); }, () => { clearInterval(alive); on.lost(); });
      // Routers forget a line that says nothing.
      alive = setInterval(() => put(ws, { t: 'ping' }), 30000);
      return { code: String(hello.code), tell: (id, data) => put(ws, { t: 'to', id, data }), close: () => { clearInterval(alive); shut(ws); } };
    },
    async join(code, on) {
      const { ws } = await dial(`/join/${code}`, 'in', (m) => { if (m.t === 'msg') on.heard(m.data); }, () => on.lost());
      return { tell: (data) => put(ws, { t: 'to', data }), close: () => shut(ws) };
    },
  };
}

/** For trying a game out: rooms between tabs of one browser on one site, without any service. */
export function meetTabs(name = 'browsiegine-lan'): Meet {
  const random = () => 1 + Math.floor(Math.random() * 1e9);
  const letters = 'BCDFGHJKMNPQRSTVWXZ23456789';
  return {
    async open(on, again) {
      const code = again || Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
      const line = new BroadcastChannel(`${name}/${code}`);
      line.onmessage = ({ data: m }) => {
        if (m.t === 'knock') line.postMessage({ t: 'in', to: m.from });
        else if (m.t === 'up') on.heard(m.from, m.data);
      };
      return { code, tell: (to, data) => line.postMessage({ t: 'down', to, data }), close: () => line.close() };
    },
    join(code, on) {
      const line = new BroadcastChannel(`${name}/${code}`);
      const me = random();
      return new Promise((done, fail) => {
        const late = setTimeout(() => { line.close(); fail(new LanError('unknown')); }, 1000);
        line.onmessage = ({ data: m }) => {
          if (m.to !== me) return;
          if (m.t === 'in') { clearTimeout(late); done({ tell: (data) => line.postMessage({ t: 'up', from: me, data }), close: () => line.close() }); }
          else if (m.t === 'down') on.heard(m.data);
        };
        line.postMessage({ t: 'knock', from: me });
      });
    },
  };
}
