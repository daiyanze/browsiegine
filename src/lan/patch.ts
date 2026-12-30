/** What a game hands over: anything that JSON can carry. */
export type Plain = null | boolean | number | string | undefined | Plain[] | { [key: string]: Plain };
type Bag = Record<string, Plain>;

const isBag = (v: unknown): v is Bag => typeof v === 'object' && v !== null;

/** A copy that stays as it is while the game goes on. Numbers keep `places` digits after the point. */
export function copy(v: unknown, places = 3): Plain {
  const by = 10 ** places;
  const go = (v: unknown): Plain => {
    if (typeof v === 'number') return Number.isInteger(v) ? v : Number.isFinite(v) ? Math.round(v * by) / by : null;
    if (Array.isArray(v)) return v.map((x) => go(x) ?? null);
    if (isBag(v)) { const o: Bag = {}; for (const k of Object.keys(v)) if (v[k] !== undefined && typeof v[k] !== 'function') o[k] = go(v[k]); return o; }
    return typeof v === 'function' ? undefined : (v as Plain);
  };
  return go(v);
}

/*
 * How a change is written: a value that is not an object stands for itself, `[v]` is a whole new
 * object or array, `[]` says that the key is gone, and `{key: change}` goes further in. An array that
 * got longer or shorter has its new length in `#`.
 */
/** What turns `a` into `b`, or undefined where nothing changed. Both must be copies. */
export function diff(a: Plain, b: Plain): Plain {
  if (a === b) return undefined;
  if (!isBag(b)) return b;
  if (!isBag(a) || Array.isArray(a) !== Array.isArray(b)) return [b];
  const out: Bag = {};
  let any = false;
  const [was, now] = [a as unknown as Bag, b as unknown as Bag];
  for (const k of Object.keys(now)) {
    const d = k in was ? diff(was[k], now[k]) : isBag(now[k]) ? [now[k]] : now[k];
    if (d !== undefined) { out[k] = d; any = true; }
  }
  if (Array.isArray(b)) { if (b.length !== (a as unknown as Plain[]).length) { out['#'] = b.length; any = true; } }
  else for (const k of Object.keys(was)) if (!(k in now)) { out[k] = []; any = true; }
  return any ? out : undefined;
}

/** `a` with the change made. `a` itself stays as it is; what did not change is shared. */
export function patch(a: Plain, d: Plain): Plain {
  if (d === undefined) return a;
  if (Array.isArray(d)) return d[0];
  if (!isBag(d)) return d;
  const out = (Array.isArray(a) ? a.slice() : { ...(a as Bag) }) as unknown as Bag;
  for (const k of Object.keys(d)) {
    const v = d[k];
    if (k === '__proto__') continue;
    if (k === '#' && Array.isArray(out)) out.length = Math.min(1e6, Number(v) || 0);
    else if (Array.isArray(v) && !v.length) delete out[k];
    else out[k] = patch(out[k], v);
  }
  return out as Plain;
}

export interface Smooth {
  /** Names of numbers that glide, wherever they are in the state: `['x', 'y']`. */
  glide?: string[];
  /** Names of angles in radians, which go the short way round. */
  turn?: string[];
  /** A number that changes by more than this between two states jumps. */
  leap?: number;
}

/** Somewhere between two states. In lists, things with an `id` are matched by it, others by their place. */
export function blend(a: Plain, b: Plain, k: number, how: Smooth): Plain {
  const glide = new Set(how.glide);
  const turn = new Set(how.turn);
  const leap = how.leap ?? Infinity;
  if (!glide.size && !turn.size) return b;
  const go = (a: Plain, b: Plain): Plain => {
    // Parts that did not change are the same object, see `patch`.
    if (a === b || !isBag(a) || !isBag(b)) return b;
    if (Array.isArray(b)) {
      if (!Array.isArray(a)) return b;
      const first = b[0];
      if (isBag(first) && 'id' in first) {
        const was = new Map(a.map((x) => [isBag(x) ? (x as Bag).id : undefined, x]));
        return b.map((x) => { const w = was.get((x as Bag)?.id); return w === undefined ? x : go(w, x); });
      }
      return a.length === b.length ? b.map((x, i) => go(a[i], x)) : b;
    }
    if (Array.isArray(a)) return b;
    const out: Bag = { ...(b as Bag) };
    for (const key of Object.keys(out)) {
      const [u, v] = [(a as Bag)[key], out[key]];
      if (typeof u === 'number' && typeof v === 'number') {
        let d = v - u;
        if (turn.has(key)) d = Math.atan2(Math.sin(d), Math.cos(d)); else if (!glide.has(key)) continue;
        if (Math.abs(d) <= leap) out[key] = u + d * k;
      } else if (isBag(v)) out[key] = go(u, v);
    }
    return out;
  };
  return go(a, b);
}

/** `v` with `was` replaced by `now`, wherever in it that is. `v` itself stays as it is. */
export function swap(v: Plain, was: unknown, now: Plain): Plain {
  if (v === was) return now;
  if (!isBag(v)) return v;
  for (const k of Object.keys(v)) if (isBag(v[k])) {
    const x = swap(v[k], was, now);
    if (x !== v[k]) { const out = (Array.isArray(v) ? (v as Plain[]).slice() : { ...v }) as Bag; out[k] = x; return out; }
  }
  return v;
}

/** `v`, still the part `k` of the way from `b` back to `a` off. Only what glides or turns, and no leaps. */
export function carry(v: Plain, a: Plain, b: Plain, k: number, how: Smooth): Plain {
  if (!isBag(v) || !isBag(a) || !isBag(b)) return v;
  const out = (Array.isArray(v) ? (v as Plain[]).slice() : { ...v }) as Bag;
  for (const key of Object.keys(out)) {
    const [x, p, q] = [out[key], a[key], b[key]];
    if (typeof x === 'number' && typeof p === 'number' && typeof q === 'number') {
      let d = p - q;
      if (how.turn?.includes(key)) d = Math.atan2(Math.sin(d), Math.cos(d)); else if (!how.glide?.includes(key)) continue;
      if (Math.abs(d) <= (how.leap ?? Infinity)) out[key] = x + d * k;
    } else out[key] = carry(x, p, q, k, how);
  }
  return out;
}
