// How a game reaches the AI that the player brings along: an address, a key and a model of the
// player's own choice. The page talks to that address directly. Nothing goes through anyone else,
// and the key never gets into a message, a saved work or an error.
import { keep, kept } from '../kept';

/** Where the AI is. A program on the player's own computer needs no key. */
export interface Place { url: string; key: string }

export interface Model {
  id: string;
  name: string;
  /** False if its name says that it makes pictures, sound or something else than text. A guess. */
  writes: boolean;
  /** The longest answer it can give, if the place says so. */
  most?: number;
}

export interface Turn { role: 'user' | 'assistant'; content: string }
export interface Answer {
  text: string;
  /** It ran out of room before it was done. */
  cut: boolean;
}
export interface AskOptions {
  signal?: AbortSignal;
  /** Gets all of the answer so far. */
  onText?: (text: string) => void;
}
/** All the workshop needs to know about an AI. A game may bring one of its own. */
export type Ask = (turns: Turn[], o?: AskOptions) => Promise<Answer>;

/**
 * address: it is no address, or the key would travel unprotected. unreachable: no answer, or the
 * place lets no web page in, which a page cannot tell apart. key: refused. missing: no such place or
 * model. limit: too many requests, or no money left. declined: the AI will not do it. busy: trouble
 * at the other end. odd: anything else.
 */
export type Trouble = 'address' | 'unreachable' | 'key' | 'missing' | 'limit' | 'declined' | 'busy' | 'odd';
export class LinkError extends Error {
  /** `message` is what the other end said, in its own language, or empty. */
  constructor(readonly trouble: Trouble, message = '', readonly status = 0) { super(message); }
}

/** The address as it is used, and all that can be chosen there. */
export interface Found { url: string; models: Model[] }

/** Addresses that players are likely to want. All but the first speak the same language. */
export const PLACES = [
  { name: 'Claude', url: 'https://api.anthropic.com/v1' },
  { name: 'OpenAI', url: 'https://api.openai.com/v1' },
  { name: 'Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/openai' },
  { name: 'OpenRouter', url: 'https://openrouter.ai/api/v1' },
  { name: 'Ollama', url: 'http://localhost:11434/v1' },
] as const;

const OTHER = /embed|rerank|moderation|whisper|transcri|tts|speech|audio|realtime|dall-?e|image|video|sora|veo|imagen/i;
const NEAR = /^(localhost|.+\.localhost|.+\.local|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|\[::1\])$/;
/** No model needs more for one work, and some places want to know. */
const MOST = 16000;

function tidy(url: string): string {
  const t = url.trim();
  const near = /^(localhost|127\.|10\.|192\.168\.|\[::1\])/.test(t);
  let u: URL;
  try { u = new URL(/^[a-z]+:\/\//i.test(t) ? t : `${near ? 'http' : 'https'}://${t}`); } catch { throw new LinkError('address'); }
  if (u.username || u.password || !(u.protocol === 'https:' || (u.protocol === 'http:' && NEAR.test(u.hostname)))) throw new LinkError('address');
  return u.origin + u.pathname.replace(/\/+$/, '').replace(/\/(chat\/completions|messages|models)$/, '').replace(/\/+$/, '');
}

/** One provider speaks a language of its own, and others offer it under an address that says so. */
const own = (url: string): boolean => { const u = new URL(url); return /(^|\.)anthropic\.com$/.test(u.hostname) || /\/anthropic(\/|$)/.test(u.pathname); };

function head(url: string, key: string): Record<string, string> {
  const k = key.trim();
  if (own(url)) return { 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true', ...(k && { 'x-api-key': k }) };
  return k ? { authorization: `Bearer ${k}` } : {};
}

async function send(url: string, key: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    // Sent on to another address, the key would go along.
    res = await fetch(url, { ...init, redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
  } catch (e) {
    if (init.signal?.aborted) throw e;
    // A key with odd letters cannot even be sent.
    throw new LinkError(/[^\x21-\x7e]/.test(key.trim()) ? 'key' : 'unreachable');
  }
  if (res.ok) return res;
  const said = await res.text().catch(() => '');
  throw new LinkError(sort(res.status, said), words(said, key), res.status);
}

function sort(status: number, said: string): Trouble {
  if (status === 402 || status === 429 || /insufficient_quota|credit balance|rate_limit/i.test(said)) return 'limit';
  if (status === 401 || status === 403 || /api[ _-]?key/i.test(said)) return 'key';
  if (status === 404) return 'missing';
  return status >= 500 || /overloaded/i.test(said) ? 'busy' : 'odd';
}

/** What an error says. Some places repeat the key in it. */
function words(said: string, key: string): string {
  let m: unknown = said;
  try {
    const j = JSON.parse(said) as { error?: { message?: unknown } | string; message?: unknown } | { error?: { message?: unknown } }[];
    const o = Array.isArray(j) ? j[0] : j;
    m = (typeof o?.error === 'object' ? o.error?.message : o?.error) ?? (o as { message?: unknown })?.message;
  } catch { if (/^\s*</.test(said)) m = ''; }
  const k = key.trim();
  const text = typeof m === 'string' ? m : '';
  return (k ? text.split(k).join('…') : text).replace(/\b(sk|key|gsk|xai|AIza)[-_A-Za-z0-9*.]{8,}/g, '…').slice(0, 300);
}

/** Asks the place what can be chosen there. Also the way to see whether address and key are right. */
export async function findModels(place: Place, signal?: AbortSignal): Promise<Found> {
  const base = tidy(place.url);
  // People leave out the last part of an address.
  const tries = /\/v\d+[a-z]*(\/|$)/.test(new URL(base).pathname) ? [base] : [`${base}/v1`, base];
  let first: unknown;
  for (const url of tries) {
    try {
      const res = await send(`${url}/models${own(url) ? '?limit=1000' : ''}`, place.key, { headers: head(url, place.key), signal });
      const j = await res.json().catch(() => null) as { data?: unknown; models?: unknown } | unknown[] | null;
      const list = Array.isArray(j) ? j : j?.data ?? j?.models;
      if (!Array.isArray(list)) throw new LinkError('missing', '', res.status);
      const models = list.map(model).filter((m) => m !== null);
      return { url, models: models.filter((m, i) => models.findIndex((o) => o.id === m.id) === i) };
    } catch (e) {
      first ??= e;
      if (!(e instanceof LinkError) || e.trouble === 'key' || e.trouble === 'limit' || e.trouble === 'busy') throw e;
    }
  }
  throw first;
}

function model(v: unknown): Model | null {
  const o = v as { id?: unknown; name?: unknown; display_name?: unknown; max_tokens?: unknown } | null;
  const id = o?.id ?? o?.name;
  if (typeof id !== 'string' || !id) return null;
  const name = [o?.display_name, o?.name].find((n) => typeof n === 'string' && n) as string | undefined;
  return { id, name: name ?? id, writes: !OTHER.test(id), ...(typeof o?.max_tokens === 'number' && o.max_tokens > 0 && { most: o.max_tokens }) };
}

/** A way to ask one model. `url` is best the one that `findModels` gave back. */
export function connect(place: Place, model: Pick<Model, 'id' | 'most'>): Ask {
  const url = tidy(place.url);
  const mine = own(url);
  return async (turns, { signal, onText } = {}) => {
    const body = { model: model.id, messages: turns, stream: true, ...(mine && { max_tokens: Math.min(MOST, model.most ?? MOST) }) };
    const res = await send(url + (mine ? '/messages' : '/chat/completions'), place.key, {
      method: 'POST', headers: { ...head(url, place.key), 'content-type': 'application/json' }, body: JSON.stringify(body), signal,
    });
    let text = '', end = '';
    const take = (data: string): void => {
      if (!data || data === '[DONE]') return;
      let j: Piece;
      try { j = JSON.parse(data) as Piece; } catch { return; }
      if (j.error) throw new LinkError(sort(0, data), words(data, place.key));
      const c = j.choices?.[0];
      const more = mine ? j.delta?.text ?? j.content?.map((b) => b.text ?? '').join('') : c?.delta?.content ?? c?.message?.content;
      end = (mine ? j.delta?.stop_reason ?? j.stop_reason : c?.finish_reason) ?? end;
      if (typeof more !== 'string' || !more) return;
      text += more;
      onText?.(text);
    };
    try {
      // Some places answer in one piece whatever they are asked.
      if (!res.body || !/event-stream/.test(res.headers.get('content-type') ?? '')) take(await res.text());
      else for await (const line of lines(res.body)) if (line.startsWith('data:')) take(line.slice(5).trim());
    } catch (e) {
      if (e instanceof LinkError || signal?.aborted) throw e;
      throw new LinkError('unreachable');
    }
    if (end === 'refusal' || end === 'content_filter') throw new LinkError('declined', text);
    return { text, cut: end === 'max_tokens' || end === 'length' };
  };
}

/** The parts of an answer that matter, in both languages. */
interface Piece {
  error?: unknown;
  delta?: { text?: string; stop_reason?: string | null };
  content?: { text?: string }[];
  stop_reason?: string | null;
  choices?: { delta?: { content?: string | null }; message?: { content?: string | null }; finish_reason?: string | null }[];
}

async function* lines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const from = body.getReader();
  const read = new TextDecoder();
  let rest = '';
  try {
    for (;;) {
      const { done, value } = await from.read();
      rest += done ? read.decode() : read.decode(value, { stream: true });
      const all = rest.split(/\r?\n/);
      rest = all.pop()!;
      yield* all;
      if (done) { if (rest) yield rest; return; }
    }
  } finally { from.cancel().catch(() => {}); }
}

/** What the player chose the last time. */
export interface KeptLink extends Place { model: string; most?: number }

/** `name` is the key under which the browser keeps it. */
export function keptLink(name: string): KeptLink {
  const v = kept(name);
  const s = (k: string): string => (typeof v[k] === 'string' ? v[k] as string : '');
  return { url: s('url'), key: s('key'), model: s('model'), ...(typeof v.most === 'number' && { most: v.most }) };
}
/** Address and model are always kept. The key only if the player said so: any script on the same site can read it. */
export function keepLink(name: string, c: KeptLink, withKey: boolean): void {
  keep(name, { url: c.url, model: c.model, most: c.most, ...(withKey && { key: c.key.trim() }) });
}
