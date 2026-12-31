// Mods for everybody in one room. Either the host picks them and the others get them, or everybody has brought
// the same ones. Only plain JSON: what comes from another device is looked at and never run.
import type { Room } from '../lan/room';
import { badLine, modFile, type ModFile } from './file';
import type { Problem } from './frame';
import type { ModKind, ModOf } from './kind';
import { textIn } from './shape';

/** `asked`: nothing has been said yet. `bad`: what came cannot be used there, or with `own`, it is not the same. */
export type ModAnswer = 'asked' | 'yes' | 'no' | 'bad';
/** With `own`: what is not the same as at the host. `changed` has the same version and is still another file. */
export interface ModDiffers { id: string; name: string; why: 'missing' | 'extra' | 'version' | 'changed'; mine?: string; theirs?: string }

/** What `SharedMods` needs of a room. A game that keeps its people in another way can bring its own. */
export interface ModRoom {
  readonly me: number;
  readonly lead: number;
  readonly host: boolean;
  readonly closed: boolean;
  readonly seats: readonly { id: number; gone?: boolean }[];
  /** The match that is on. Until it is over the mods stay as they are. */
  readonly round?: number | null;
  on(what: 'seats' | 'host' | 'link', fn: (what: any) => void): () => void;
  remove(id: number): void;
  /** Who hears what `call` says at the others, or nobody any more. `over` is for when the room is gone. */
  answer(part: 'mods', by: { heard(from: number, data: any): void; over(): void } | null): void;
  /** To everybody else or to one. All of it has to arrive, and in the same order. */
  call(part: 'mods', data: unknown, to?: number): void;
}
export interface SharedModsOptions<K> {
  kind: K;
  /** Everybody brings the same mods, these here, and whoever has others cannot stay in the room. Left out, the host picks for all. */
  own?: ModFile[];
  /** Parts of a mod that only work for one who plays alone. A mod with one of them is not taken. */
  alone?: readonly string[];
  /** Letters in all files together. */
  most?: number;
}
/** These mods cannot be played together, and why. */
export class SharedModsError extends Error {
  constructor(readonly problems: Problem[]) { super(problems.map((p) => [p.mod, p.at, p.text].filter(Boolean).join(' ')).join('\n')); this.name = 'SharedModsError'; }
}

interface Has { id: string; name: string; version: string; stamp: string }
interface Pick<M> { stamp: string; files: ModFile[]; mods: M[] }
type Word =
  /** Somebody is new here, or back. */
  | { t: 'hi'; s: string; a: ModAnswer; has?: Has[] }
  | { t: 'say'; s: string; a: ModAnswer; has?: Has[] }
  /** From the host: what is picked, by its stamp, and the files in pieces. */
  | { t: 'now'; s: string }
  | { t: 'want' }
  | { t: 'pick'; s: string; i: number; n: number; d: string };

const MOST = 200_000;
/** Far below what a line takes at once, even if every letter needs six. */
const PIECE = 16_000;
const MANY = 64;

/** By what is in it: neither spaces nor the order of the keys count. */
const plain = (v: unknown): string => (Array.isArray(v) ? `[${v.map(plain).join()}]` : v && typeof v === 'object' ? `{${Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${JSON.stringify(k)}:${plain(x)}`).join()}}` : JSON.stringify(v));
/** It keeps apart what differs by chance. It is no protection from somebody who changes the game itself, and nothing here is. */
function stampOf(text: string): string {
  const h = [0xdeadbeef, 0x41c6ce57, 0x9e3779b9, 0x2545f491], by = [2654435761, 1597334677, 3266489917, 668265263];
  for (let i = 0; i < text.length; i++) for (let k = 0; k < 4; k++) h[k] = Math.imul(h[k] ^ (text.charCodeAt(i) + k), by[k]) ^ (h[k] >>> 13);
  return h.map((x, k) => (Math.imul(x ^ (x >>> 16), by[3 - k]) >>> 0).toString(36)).join('-');
}

// After a page was loaded anew, nobody is asked about the same mods once more. By the seat, which stays the same then.
const KEY = 'syndroo-mods-yes';
function kept(): string[] { try { const all = JSON.parse(sessionStorage.getItem(KEY) ?? '[]'); return Array.isArray(all) ? all.map(String) : []; } catch { return []; } }
function keep(all: string[]): void { try { sessionStorage.setItem(KEY, JSON.stringify(all.slice(-20))); } catch { /* Then somebody is asked twice. */ } }

/**
 * Make one on every device as soon as there is a room. The host calls `set`, all others see `mine` become `asked`,
 * and once `ready` is true all of them have the same `files`. Begin only then. Whoever comes later is asked
 * as well, whoever is back goes on with what it had, and a new host has everything the last one had.
 */
export class SharedMods<K extends ModKind<any>> {
  private pick: Pick<ModOf<K>> = { stamp: '', files: [], mods: [] };
  private a: ModAnswer = 'yes';
  /** What this player has agreed to. */
  private agreed = new Set<string>();
  private others = new Map<number, { s: string; a: ModAnswer; has?: Has[] }>();
  private pieces: string[] = [];
  private coming = '';
  private bad: Problem[] = [];
  private unlike: ModDiffers[] = [];
  private has: Has[] | undefined;
  private listeners = new Set<() => void>();
  private off: (() => void)[];
  private over = false;

  constructor(private room: ModRoom | Room, private o: SharedModsOptions<K>) {
    if (o.own) {
      const { files, mods } = this.look(o.own);
      // Everywhere in the same order, whatever the order in which they were installed.
      const all = files.map((file, i) => ({ file, mod: mods[i] })).sort((a, b) => (a.mod.id < b.mod.id ? -1 : 1));
      this.pick = this.made(all.map((x) => x.file), all.map((x) => x.mod));
      this.has = all.map(({ mod }) => ({ id: mod.id, name: textIn(mod.name, 'en'), version: mod.version, stamp: stampOf(plain(mod)) }));
    }
    const { room: r } = this;
    this.off = [r.on('seats', () => this.seats()), r.on('host', () => this.led()), r.on('link', (up: boolean) => { if (up) this.hello(); })];
    r.answer('mods', { heard: (from, m) => this.heard(from, m), over: () => this.close() });
    if (r.closed) this.close(); else this.hello();
  }

  /** What is picked, to show it before anybody agrees. Texts of others: show them as text, never as HTML. */
  get list(): readonly ModOf<K>[] { return this.pick.mods; }
  /** For `ModFrame`. Nothing until this player has agreed. */
  get files(): ModFile[] { return this.a === 'yes' ? [...this.pick.files] : []; }
  /** The same on every device that has the same mods, and '' without any. Send it along with the word to begin to be sure. */
  get stamp(): string { return this.pick.stamp; }
  /** What this player has said. While it is `asked`, show the question. */
  get mine(): ModAnswer { return this.a; }
  /** What was wrong when `mine` is `bad`. */
  get problems(): readonly Problem[] { return this.bad; }
  /** With `own`: in what this device differs from the host. It is removed from the room right after that. */
  get differs(): readonly ModDiffers[] { return this.unlike; }
  /** What the player in this seat has said. */
  of(id: number): ModAnswer {
    if (id === this.room.me) return this.a;
    const x = this.others.get(id);
    if (this.has) return !x?.has ? 'asked' : differ(this.has, x.has).length ? 'bad' : 'yes';
    return !this.pick.stamp ? 'yes' : x?.s === this.pick.stamp ? x.a : 'asked';
  }
  /** Whether everybody who is there has the same mods. Those who dropped out are not waited for. */
  get ready(): boolean { return !this.over && this.room.seats.every((s) => s.gone || this.of(s.id) === 'yes'); }

  /** Something of the above is different. Returns what stops the listening. */
  on(what: 'change', fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  /** Only the host, and only between two matches: these mods from now on, or none with an empty list. Everybody else is asked. Throws a `SharedModsError`. */
  set(files: ModFile[]): void {
    if (this.over) return;
    if (this.has) throw new Error('everybody brings their own mods here');
    if (!this.room.host) throw new Error('only the host picks the mods');
    if (this.room.round != null) throw new Error('a match is on: end it first');
    const { files: all, mods } = this.look(files);
    this.take(this.made(all, mods), 'yes');
    if (this.pick.stamp) { this.send(); this.tell({ t: 'say', ...this.word }); } else this.tellNow();
    this.changed();
  }
  /** Yes to what the host has picked. */
  agree(): void { this.say('yes'); }
  /** No. The player stays in the room, and everybody can see who it was. The host picks something else, goes on without mods, or removes the player. */
  refuse(): void { this.say('no'); }
  /** Stops listening. Leaving the room does it, too. */
  close(): void {
    if (this.over) return;
    this.over = true;
    for (const f of this.off) f();
    this.room.answer('mods', null);
    this.listeners.clear();
  }

  private say(a: 'yes' | 'no'): void {
    if (this.over || this.has || !this.pick.stamp || this.a === 'bad' || this.a === a) return;
    this.a = a;
    this.note(a === 'yes');
    this.tell({ t: 'say', s: this.pick.stamp, a });
    this.changed();
  }
  private known(stamp: string): boolean { return this.agreed.has(stamp) || kept().includes(`${this.room.me} ${stamp}`); }
  private note(yes: boolean): void {
    const { stamp } = this.pick, line = `${this.room.me} ${stamp}`, rest = kept().filter((x) => x !== line);
    if (yes) this.agreed.add(stamp); else this.agreed.delete(stamp);
    keep(yes ? [...rest, line] : rest);
  }
  private changed(): void { for (const fn of [...this.listeners]) fn(); }
  private tell(w: Word, to?: number): void { this.room.call('mods', w, to); }
  private get word() { return { s: this.pick.stamp, a: this.a, ...(this.has ? { has: this.has } : {}) }; }
  private hello(): void { this.pieces = []; this.coming = ''; this.tell({ t: 'hi', ...this.word }); if (this.room.host) this.tellNow(); }
  private tellNow(to?: number): void { if (!this.has) this.tell({ t: 'now', s: this.pick.stamp }, to); }
  private seats(): void {
    for (const id of this.others.keys()) if (!this.room.seats.some((s) => s.id === id)) this.others.delete(id);
    this.changed();
  }
  /** What the new host has counts, should the last one have changed it with its last word. */
  private led(): void {
    this.pieces = [];
    this.coming = '';
    if (this.room.host) { this.tellNow(); for (const id of [...this.others.keys()]) this.judge(id); }
    this.changed();
  }

  /** Reads and checks. Throws with all that is wrong. */
  private look(given: ModFile[]): Pick<ModOf<K>> {
    const { kind, alone = [], most = MOST } = this.o, faults: Problem[] = [], mods: ModOf<K>[] = [], ids = new Set<string>();
    const wrong = (f: ModFile | null, at: string, text: string, line?: number) => void faults.push({ why: 'mod', mod: f?.name ?? '', at, text, ...(line ? { line } : {}) });
    if (given.length > MANY || given.reduce((n, f) => n + f.text.length, 0) > most) wrong(null, '', `too much for playing together: at most ${MANY} mods and ${most} letters`);
    else for (const f of given) {
      if (f.script) { wrong(f, '', 'is a script. Only .json mods can be played together'); continue; }
      let mod: ModOf<K>;
      try { mod = JSON.parse(f.text); } catch (e) { wrong(f, '', (e as Error).message, badLine(f.text)); continue; }
      const all = kind.check(mod);
      if (!all.length) {
        for (const k of alone) if ((mod as Record<string, unknown>)[k] !== undefined) all.push({ at: k, text: 'only works when playing alone' });
        if (ids.has(mod.id)) all.push({ at: 'id', text: `another mod already has the id ${mod.id}` });
        ids.add(mod.id);
      }
      for (const x of all) wrong(f, x.at, x.text);
      mods.push(mod);
    }
    if (faults.length) throw new SharedModsError(faults);
    return this.made(given.map(({ name, text }) => ({ name, text, script: false })), mods);
  }
  private made(files: ModFile[], mods: ModOf<K>[]): Pick<ModOf<K>> { return { stamp: mods.length ? stampOf(`${this.o.kind.call} ${plain(mods)}`) : '', files, mods }; }
  private take(p: Pick<ModOf<K>>, a: ModAnswer, bad: Problem[] = []): void { this.pick = p; this.a = a; this.bad = bad; if (a === 'yes' && p.stamp && !this.has) this.note(true); }

  private send(to?: number): void {
    const all = JSON.stringify(this.pick.files.map((f) => [f.name, f.text])), n = Math.ceil(all.length / PIECE);
    for (let i = 0; i < n; i++) this.tell({ t: 'pick', s: this.pick.stamp, i, n, d: all.slice(i * PIECE, (i + 1) * PIECE) }, to);
  }
  /** Everything here can be anything. */
  private heard(from: number, m: Word | null): void {
    if (this.over || !m || typeof m !== 'object') return;
    const { room } = this;
    if (m.t === 'hi' || m.t === 'say') {
      this.others.set(from, { s: String(m.s), a: m.a === 'yes' || m.a === 'no' || m.a === 'bad' ? m.a : 'asked', has: listed(m.has) });
      if (m.t === 'hi') {
        this.tell({ t: 'say', ...this.word }, from);
        if (room.host && !this.has && m.s !== this.pick.stamp) this.give(from);
      }
      this.judge(from);
      this.changed();
    } else if (m.t === 'want') { if (room.host && !this.has) this.give(from); }
    else if (from !== room.lead || this.has) return;
    else if (m.t === 'now') {
      if (m.s === this.pick.stamp) return;
      if (m.s) return this.tell({ t: 'want' }, from);
      this.take({ stamp: '', files: [], mods: [] }, 'yes');
      this.changed();
    } else if (m.t === 'pick') this.piece(m);
  }
  private give(to: number): void { if (this.pick.stamp) this.send(to); else this.tellNow(to); }
  private piece({ s, i, n, d }: Word & { t: 'pick' }): void {
    if (i === 0) { this.pieces = []; this.coming = String(s); }
    // With what JSON adds to the letters, a text can get longer, but not without an end.
    if (typeof d !== 'string' || d.length > PIECE || s !== this.coming || i !== this.pieces.length || !(n <= ((this.o.most ?? MOST) * 6 + 1e5) / PIECE)) return;
    this.pieces.push(d);
    if (this.pieces.length < n) return;
    const text = this.pieces.join('');
    this.pieces = [];
    this.coming = '';
    if (s === this.pick.stamp) return;
    try {
      const got = this.look((JSON.parse(text) as [string, string][]).map(([name, text]) => modFile(String(name).slice(0, 200), String(text))));
      if (got.stamp !== s) throw new Error('is not what the host has');
      this.take(got, this.known(got.stamp) ? 'yes' : 'asked');
    } catch (e) {
      // It is still known by its stamp, so that the others see for what this answer is.
      this.take({ stamp: String(s), files: [], mods: [] }, 'bad', e instanceof SharedModsError ? e.problems : [{ why: 'mod', mod: '', at: '', text: (e as Error).message }]);
    }
    if (this.a !== 'asked') this.tell({ t: 'say', ...this.word });
    this.changed();
  }
  /** With `own`: compares. The host removes whoever is not the same, and that one can see why. */
  private judge(id: number): void {
    const has = this.others.get(id)?.has;
    if (!this.has || !has) return;
    if (id === this.room.lead) this.unlike = differ(this.has, has);
    if (!this.room.host || !differ(this.has, has).length) return;
    // First what is here, then the door.
    this.tell({ t: 'say', ...this.word }, id);
    this.room.remove(id);
  }
}

function listed(has: unknown): Has[] | undefined {
  if (!Array.isArray(has) || has.length > MANY) return undefined;
  const s = (v: unknown) => String(v ?? '').slice(0, 80);
  return has.map((h) => ({ id: s(h?.id), name: s(h?.name), version: s(h?.version), stamp: s(h?.stamp) }));
}
function differ(mine: Has[], theirs: Has[]): ModDiffers[] {
  const out: ModDiffers[] = [];
  for (const t of theirs) {
    const m = mine.find((m) => m.id === t.id), about = { id: t.id, name: t.name, theirs: t.version };
    if (!m) out.push({ ...about, why: 'missing' });
    else if (m.version !== t.version) out.push({ ...about, why: 'version', mine: m.version });
    else if (m.stamp !== t.stamp) out.push({ ...about, why: 'changed', mine: m.version });
  }
  for (const m of mine) if (!theirs.some((t) => t.id === m.id)) out.push({ id: m.id, name: m.name, why: 'extra', mine: m.version });
  return out;
}
