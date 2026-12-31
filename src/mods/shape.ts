// What a mod is made of. A shape looks at one value and says what is wrong with it. The author of
// the mod reads that, so it names the place and what is needed there.

export interface Fault {
  /** Where, such as `drops.coin.speed`. '' is the mod as a whole. */
  at: string;
  text: string;
}
/** A game may bring shapes of its own: an object with a `check` is all it takes. */
export interface Shape<T> {
  check(value: unknown, at: string, faults: Fault[]): void;
  /** Never there. It only carries the type. */
  readonly is?: T;
}
export type Of<S> = S extends Shape<infer T> ? T : never;

const shape = <T>(needs: string, ok: (v: unknown) => boolean): Shape<T> => ({
  check(v, at, faults) { if (!ok(v)) faults.push({ at, text: `needs ${needs}` }); },
});
const isGroup = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function num(low: number, high: number, whole = false): Shape<number> {
  return shape(`a ${whole ? 'whole ' : ''}number from ${low} to ${high}`, (v) => typeof v === 'number' && v >= low && v <= high && (!whole || Number.isInteger(v)));
}
export function flag(): Shape<boolean> { return shape('true or false', (v) => typeof v === 'boolean'); }
/** Six digits, such as #ff4d4d. */
export function color(): Shape<string> { return shape('a colour such as #ff4d4d', (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)); }
export function pick<const T extends string>(from: readonly T[]): Shape<T> { return shape(`one of ${from.join(', ')}`, (v) => from.includes(v as T)); }
export function text(most: number): Shape<string> { return shape(`a text of 1 to ${most} letters`, (v) => typeof v === 'string' && !!v.trim() && [...v].length <= most); }

/** One text for every language, or one for each: `{ en: 'Coin', zh: '金币' }`. */
export type Texts = string | Readonly<Record<string, string>>;
export function texts(most: number): Shape<Texts> {
  const one = text(most);
  return {
    check(v, at, faults) {
      if (!isGroup(v)) return one.check(v, at, faults);
      if (!Object.keys(v).length) faults.push({ at, text: 'needs a text in at least one language' });
      for (const [k, x] of Object.entries(v)) {
        if (/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(k)) one.check(x, `${at}.${k}`, faults);
        else faults.push({ at: `${at}.${k}`, text: 'needs a language such as en as its key' });
      }
    },
  };
}
/** The text in this language, else in English, else in any. */
export function textIn(t: Texts, lang: string): string {
  if (typeof t === 'string') return t;
  const of = (k: string) => (Object.hasOwn(t, k) ? t[k] : undefined);
  return of(lang) ?? of(lang.split('-')[0]) ?? of('en') ?? Object.values(t)[0] ?? '';
}

/** A function, which the game calls through `Door.run`. Only a script can bring one, a JSON file cannot. */
export function run<F extends (...args: any[]) => unknown>(): Shape<F> { return shape('a function, which only a .js mod can have', (v) => typeof v === 'function'); }

export function list<T>(of: Shape<T>, least: number, most: number): Shape<T[]> {
  return {
    check(v, at, faults) {
      if (!Array.isArray(v) || v.length < least || v.length > most) return void faults.push({ at, text: `needs a list of ${least} to ${most}` });
      // Not forEach, which skips holes.
      for (let i = 0; i < v.length; i++) of.check(v[i], `${at}[${i}]`, faults);
    },
  };
}

type Shapes = Record<string, Shape<any>>;
type All<M extends Shapes, N extends Shapes> = { [K in keyof M]: Of<M[K]> } & { [K in keyof N]?: Of<N[K]> };
/** An object with these keys and no others: those of `must` have to be there, those of `may` can be left out. */
export function group<M extends Shapes, N extends Shapes = {}>(must: M, may: N = {} as N): Shape<All<M, N>> {
  const all: Shapes = { ...must, ...may };
  return {
    check(v, at, faults) {
      if (!isGroup(v)) return void faults.push({ at, text: 'needs { ... }' });
      const dot = at && `${at}.`;
      for (const k of Object.keys(must)) if (v[k] === undefined) faults.push({ at: dot + k, text: 'is missing' });
      for (const [k, x] of Object.entries(v)) {
        if (!Object.hasOwn(all, k)) faults.push({ at: dot + k, text: `is not known here. Known are ${Object.keys(all).join(', ')}` });
        else if (x !== undefined) all[k].check(x, dot + k, faults);
      }
    },
  };
}

const ID = /^[a-z][a-z0-9-]{1,31}$/;
export const isId = (v: unknown): boolean => typeof v === 'string' && ID.test(v) && !(v in {});
export const ID_NEEDS = '2 to 32 lower-case letters, digits and dashes';
/** Things that the mod names itself, by id. `taken` are ids that the game already has. */
export function map<T>(of: Shape<T>, most: number, taken: readonly string[] = []): Shape<Record<string, T>> {
  return {
    check(v, at, faults) {
      if (!isGroup(v)) return void faults.push({ at, text: 'needs { ... }' });
      const all = Object.entries(v);
      if (all.length > most) faults.push({ at, text: `has ${all.length} entries, at most ${most} are allowed` });
      for (const [k, x] of all.slice(0, most)) {
        if (!isId(k)) faults.push({ at: `${at}.${k}`, text: `needs ${ID_NEEDS} as its key` });
        else if (taken.includes(k)) faults.push({ at: `${at}.${k}`, text: 'has the id of something that is already in the game' });
        else of.check(x, `${at}.${k}`, faults);
      }
    },
  };
}

/** For numbers that a mod gives while the game runs: kept between `low` and `high`, and `or` if it is no number at all. */
export function within(v: unknown, low: number, high: number, or: number): number {
  return typeof v === 'number' && !Number.isNaN(v) ? Math.min(high, Math.max(low, v)) : or;
}
