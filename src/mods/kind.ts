import type { Fault, Of, Shape, Texts } from './shape';
import { ID_NEEDS, group, isId, text, texts } from './shape';

/** What every mod says about itself, in every game. */
export interface ModAbout {
  /** The version of the game's mod interface that it was written for. */
  api: number;
  /** Never changes once the mod is out. */
  id: string;
  /** Such as 1.0.0. */
  version: string;
  name: Texts;
  about?: Texts;
  author?: string;
}
export interface ModRules<P extends Record<string, Shape<any>>> {
  /** What scripts call to hand in a mod: with `Stars` it is `Stars.mod({ ... })`. */
  call: string;
  /** Goes up by one when mods written before would no longer work. */
  api: number;
  /** The oldest one that still works. Left out, it is `api`. */
  since?: number;
  /** What a mod may bring. It can leave out any of them. */
  parts: P;
  /** For what shapes cannot see, such as two numbers that do not go together. Runs once everything else is right. */
  check?(mod: ModAbout & { [K in keyof P]?: Of<P[K]> }): Fault[];
}
/** The type of a mod of this kind. */
export type ModOf<K> = K extends ModKind<infer P> ? ModAbout & { [N in keyof P]?: Of<P[N]> } : never;

/** What a mod for this game looks like. This is all that differs from one game to the next. */
export class ModKind<P extends Record<string, Shape<any>>> {
  readonly call: string;
  private shape: Shape<unknown>;

  constructor(private rules: ModRules<P>) {
    this.call = rules.call;
    const { api, since = api, parts } = rules;
    const must = {
      api: { check(v: unknown, at: string, faults: Fault[]) {
        if (!Number.isInteger(v)) faults.push({ at, text: `needs the version it was written for, now ${api}` });
        else if ((v as number) > api) faults.push({ at, text: `is ${v}, but this game only knows ${api}. The game is too old for this mod` });
        else if ((v as number) < since) faults.push({ at, text: `is ${v}, but this game needs ${since === api ? api : `${since} to ${api}`}. The mod is too old for this game` });
      } },
      id: { check(v: unknown, at: string, faults: Fault[]) { if (!isId(v)) faults.push({ at, text: `needs ${ID_NEEDS}` }); } },
      version: { check(v: unknown, at: string, faults: Fault[]) { if (typeof v !== 'string' || !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(v)) faults.push({ at, text: 'needs a version such as 1.0.0' }); } },
      name: texts(40),
    };
    for (const k of Object.keys(parts)) if (k in must || k === 'about' || k === 'author') throw new Error(`every mod already has "${k}"`);
    this.shape = group(must, { about: texts(300), author: text(40), ...parts });
  }

  /** What is wrong with it. Nothing, if the list is empty. Neither the page nor the game is touched, so it works anywhere. */
  check(raw: unknown): Fault[] {
    const faults: Fault[] = [];
    // One written for another version is wrong in many places, and only this one matters.
    const api = raw && typeof raw === 'object' ? (raw as { api?: unknown }).api : undefined;
    this.shape.check(raw, '', faults);
    const old = Number.isInteger(api) ? faults.filter((f) => f.at === 'api') : [];
    if (old.length) return old;
    return faults.length ? faults : this.rules.check?.(raw as never) ?? [];
  }
}
