// Where a host and its guests find each other. It passes on what browsers need to connect inside a
// local network, and nothing of the game. It writes nothing down: a room is there as long as its
// host holds the line, and what is said here is gone once it is passed on.
import { DurableObject } from 'cloudflare:workers';

interface Env { ROOMS: DurableObjectNamespace<MeetRoom>; ORIGINS: string }
/** What a line is for. It lives with the line and survives when the room sleeps. */
interface Who { host: boolean; id: number; key: string; said: number }

// Without vowels, so that no words come up, and without letters that look like digits.
const LETTERS = 'BCDFGHJKMNPQRSTVWXZ23456789';
const GUESTS = 16;
const LONG = 16384;
/** Connecting takes about ten messages. */
const MUCH = 200;

const socket = (req: Request) => req.headers.get('Upgrade')?.toLowerCase() === 'websocket';
const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => LETTERS[n % LETTERS.length]).join('');

export default {
  async fetch(req, env): Promise<Response> {
    const url = new URL(req.url);
    const join = /^\/join\/([A-Z0-9]{4,8})$/.exec(url.pathname);
    if (url.pathname !== '/open' && !join) return new Response('not here', { status: 404 });
    if (!socket(req)) return new Response('this is for WebSockets', { status: 426 });
    const allowed = env.ORIGINS.split(/\s+/).filter(Boolean);
    if (allowed.length && !allowed.includes(req.headers.get('Origin') ?? '')) return new Response('not for this page', { status: 403 });
    const at = (code: string) => env.ROOMS.get(env.ROOMS.idFromName(code));
    if (join) return at(join[1]).fetch(req);
    const wish = url.searchParams.get('code') ?? '';
    for (let i = 0; i < 6; i++) {
      const code = i === 0 && /^[A-Z0-9]{4}$/.test(wish) ? wish : newCode();
      const res = await at(code).fetch(new Request(`https://meet/open?code=${code}&key=${encodeURIComponent((url.searchParams.get('key') ?? '').slice(0, 64))}`, req));
      if (res.status !== 409) return res;
    }
    return new Response('no free code', { status: 503 });
  },
} satisfies ExportedHandler<Env>;

export class MeetRoom extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Answered without waking the room.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
  }

  private lines(host: boolean): { ws: WebSocket; who: Who }[] {
    return this.ctx.getWebSockets(host ? 'host' : 'guest').map((ws) => ({ ws, who: ws.deserializeAttachment() as Who })).filter(({ ws }) => ws.readyState === 1);
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const [client, server] = Object.values(new WebSocketPair());
    const host = this.lines(true)[0];
    if (url.pathname === '/open') {
      const key = url.searchParams.get('key') ?? '';
      if (host) {
        if (!key || host.who.key !== key) return new Response('taken', { status: 409 });
        // The same host, back before its old line was found dead.
        host.who.key = '';
        host.ws.serializeAttachment(host.who);
        host.ws.close(4000, 'moved');
      }
      this.ctx.acceptWebSocket(server, ['host']);
      server.serializeAttachment({ host: true, id: 0, key, said: 0 } satisfies Who);
      server.send(JSON.stringify({ t: 'code', code: url.searchParams.get('code') }));
    } else {
      const guests = this.lines(false);
      const why = !host ? 'unknown' : guests.length >= GUESTS ? 'full' : '';
      if (why) {
        // A page cannot read the status of a refused WebSocket, so it is told on one.
        server.accept();
        server.send(JSON.stringify({ t: 'no', why }));
        server.close(4001, why);
      } else {
        this.ctx.acceptWebSocket(server, ['guest']);
        // Never used twice, not even after the room has slept.
        server.serializeAttachment({ host: false, id: crypto.getRandomValues(new Uint32Array(1))[0], key: '', said: 0 } satisfies Who);
        server.send(JSON.stringify({ t: 'in' }));
      }
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws: WebSocket, text: string | ArrayBuffer): void {
    const who = ws.deserializeAttachment() as Who;
    if (typeof text !== 'string' || text.length > LONG || ++who.said > (who.host ? MUCH * GUESTS : MUCH)) { ws.close(4002, 'too much'); return; }
    ws.serializeAttachment(who);
    let m: { t?: string; id?: number; data?: unknown };
    try { m = JSON.parse(text); } catch { return; }
    if (m?.t !== 'to') return;
    if (who.host) this.lines(false).find((l) => l.who.id === m.id)?.ws.send(JSON.stringify({ t: 'msg', data: m.data }));
    else this.lines(true)[0]?.ws.send(JSON.stringify({ t: 'msg', id: who.id, data: m.data }));
  }

  webSocketClose(ws: WebSocket): void {
    const who = ws.deserializeAttachment() as Who;
    if (who.host && who.key) for (const g of this.lines(false)) g.ws.close(4003, 'the host left');
  }
}
