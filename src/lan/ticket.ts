/** What a device needs to get its seat back, also after its page was loaded anew. */
export interface Ticket {
  code: string; id: number;
  /** The secret of the seat. */
  key: string;
  /** What the others know this player by. No secret. */
  self: string;
  version: string | number;
  /** When the page was closed, as `Date.now()`. Not there while it is open, or when it crashed. */
  left?: number;
}

const name = (game: string) => `syndroo-lan/${game}`;
// Some browsers throw as soon as a page only asks for its storage.
function read(store: () => Storage, game: string): Ticket | null {
  try {
    const t = JSON.parse(store().getItem(name(game)) ?? 'null');
    return t && typeof t.code === 'string' && Number.isSafeInteger(t.id) && typeof t.key === 'string' && typeof t.self === 'string' ? t : null;
  } catch { return null; }
}
function write(store: () => Storage, game: string, t: Ticket | null): void {
  try { if (t) store().setItem(name(game), JSON.stringify(t)); else store().removeItem(name(game)); } catch { /* Then a new page does not find back. */ }
}
const tab = () => sessionStorage;
const all = () => localStorage;

/** Each tab has its own while it is open, so that two tabs can sit in one room. */
export function keep(game: string, t: Ticket): void { write(tab, game, t); }
/** The page closes. From now on another tab may go on in its place. */
export function lay(game: string, t: Ticket): void { const gone = { ...t, left: Date.now() }; write(tab, game, gone); write(all, game, gone); }
export function forget(game: string, key: string): void { for (const store of [tab, all]) if (read(store, game)?.key === key) write(store, game, null); }
/** The own one, or that of a tab that was closed no more than `seconds` ago. */
export function find(game: string, version: string | number, seconds: number): Ticket | null {
  for (const store of [tab, all]) {
    const t = read(store, game);
    if (t && t.version === version && (t.left === undefined || Math.abs(Date.now() - t.left) < seconds * 1000)) return t;
  }
  return null;
}
/** No other tab takes this one as well. */
export function take(game: string, t: Ticket): void { if (read(all, game)?.key === t.key) write(all, game, null); }
