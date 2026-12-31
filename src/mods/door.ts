// The game's side, inside of the frame.
import type { ModFile } from './file';
import { badLine } from './file';
import type { ModKind, ModOf } from './kind';
import type { Shape } from './shape';

interface Given { data: unknown; mods: ModFile[]; now: number }

const lineIn = (stack: unknown): number | undefined => Number(/syndroo-mod-\d+\.js:(\d+)/.exec(String(stack))?.[1]) || undefined;

/** Null when this is not a frame made by `ModFrame`, so one and the same script can be the page and the game. */
export function enter<Data = unknown>(): Door<Data> | null {
  const given = (globalThis as { syndrooFrame?: Given }).syndrooFrame;
  return given ? new Door<Data>(given) : null;
}

/** What the game has in the frame: its mods, and a way to talk to the page. Made by `enter`. */
export class Door<Data = unknown> {
  readonly data: Data;
  /** What the page says with `frame.tell`. */
  onTell: (data: unknown) => void = () => {};
  /** Which file a mod came from. */
  private from = new WeakMap<object, number>();
  /** What has failed and is not called any more. */
  private off = new Set<string>();

  /** @internal */
  constructor(private given: Given) {
    this.data = given.data as Data;
    addEventListener('message', (e) => { if (e.source === parent && e.data?.syndroo === 'tell') this.onTell(e.data.data); });
  }

  /** To the page. Whatever can be copied can be said, so no functions. */
  say(said: unknown): void { parent.postMessage({ syndroo: 'say', said }, '*'); }

  /** Runs and checks the mods, in their order. One with something wrong is left out, and the page is told what it is. Call it once, before the game starts. */
  load<P extends Record<string, Shape<any>>>(kind: ModKind<P>): ModOf<ModKind<P>>[] {
    const good: ModOf<ModKind<P>>[] = [], ids = new Set<string>();
    let found: unknown[] = [];
    if (this.given.mods.some((m) => m.script)) Object.defineProperty(globalThis, kind.call, { value: Object.freeze({ mod: (def: unknown) => void found.push(def) }) });
    this.given.mods.forEach((file, n) => {
      found = [];
      if (!(file.script ? this.start(file, n) : this.parse(file, n, found))) return;
      if (found.length !== 1) return this.wrong(n, '', found.length ? `${kind.call}.mod() was called more than once` : `${kind.call}.mod() was not called`);
      const mod = found[0] as ModOf<ModKind<P>>;
      // Looking at it can already run code of the mod.
      try {
        const faults = kind.check(mod);
        if (!faults.length && ids.has(mod.id)) faults.push({ at: 'id', text: `another mod already has the id ${mod.id}` });
        if (faults.length) return faults.forEach((f) => this.wrong(n, f.at, f.text));
      } catch (e) { return this.wrong(n, '', String(e), lineIn(e instanceof Error && e.stack)); }
      ids.add(mod.id);
      this.from.set(mod, n);
      good.push(mod);
    });
    // Too late now.
    found = [];
    return good;
  }

  /**
   * Calls something of a mod. If it throws, the page is told, the answer is undefined, and whatever has the
   * same `at` in this mod is not called again. Every call from the game into a mod should go through here.
   */
  run<T>(mod: object, at: string, call: () => T): T | undefined {
    const n = this.from.get(mod) ?? -1, key = `${n} ${at}`;
    if (this.off.has(key)) return undefined;
    try { return call(); } catch (e) {
      this.off.add(key);
      this.wrong(n, at, e instanceof Error ? e.message : String(e), lineIn(e instanceof Error && e.stack));
      return undefined;
    }
  }

  private wrong(n: number, at: string, text: string, line?: number): void {
    parent.postMessage({ syndroo: 'problem', why: 'mod', mod: this.given.mods[n]?.name ?? '', at, text, line }, '*');
  }
  /** The frame itself tells what goes wrong here, with the line. */
  private start(file: ModFile, n: number): boolean {
    let ok = true;
    const failed = () => { ok = false; };
    addEventListener('error', failed);
    this.given.now = n;
    const s = document.createElement('script');
    // In a function, so that two mods can use the same names. On one line, so that lines are counted right.
    s.textContent = `(function () { ${file.text}\n})();\n//# sourceURL=syndroo-mod-${n}.js`;
    document.head.append(s);
    s.remove();
    this.given.now = -1;
    removeEventListener('error', failed);
    return ok;
  }
  private parse(file: ModFile, n: number, found: unknown[]): boolean {
    try { found.push(JSON.parse(file.text)); return true; } catch (e) {
      this.wrong(n, '', (e as Error).message, badLine(file.text));
      return false;
    }
  }
}
