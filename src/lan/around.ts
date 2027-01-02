// How devices in one network let each other know of something before anybody has a code. A page cannot do that, so the program
// around it has to bring the way. It touches no page: a server uses it as well.

/** Why nobody can be seen at the moment: the player or the system does not allow it, there is no network, or '' if it works. */
export type Blind = '' | 'blocked' | 'offline';
/** One notice of each device, which all the others in the same network can see. The program around the game brings it. */
export interface Around {
  /** Puts this up in place of what was there before, or takes it down with null. It is at most `LONGEST` bytes of UTF-8. */
  show(text: string | null): void;
  /**
   * Tells what the others show, from now on and what is already there, and null when it is taken down or the device is gone.
   * `from` is any name for the one that shows it, the same as long as it does. The own notice is left out. Returns what stops it.
   * `state`, for a way that knows, hears why nothing can be seen and '' when it works again.
   */
  look(fn: (from: string, text: string | null) => void, state?: (no: Blind) => void): () => void;
}
/** For a way that only sends and gets single texts, such as UDP. They may get lost, come twice or in another order. */
export interface Cast {
  /** To everybody in the network who listens. */
  send(text: string): void;
  /** What comes in, the own ones too if that is easier. Returns what stops it. `state` is the same as for an `Around`. */
  on(fn: (text: string) => void, state?: (no: Blind) => void): () => void;
}

/** So many bytes a notice has at most, so that it fits into one packet and into the record of a service of Bonjour. */
export const LONGEST = 1000;
export const bytes = (text: string): number => new TextEncoder().encode(text).length;
/** What is up is said again so often, and somebody who has said nothing for so long is gone. Four in a row have to get lost. */
const AGAIN = 2000, GONE = 9000;
/** Wi-Fi does not repeat what is for everybody, so what is new is said a few times, after so many milliseconds. */
const TIMES = [0, 150, 500];
const MARK = 'syndroo1', MOST = 200;

/**
 * Makes an `Around` of a way that only sends texts. Each of them is `syndroo1 <from> <word>`, where `from` is made up
 * anew each time and the word is `is <notice>`, `off`, or `who` from somebody who begins to look.
 */
export function aroundCast(cast: Cast): Around {
  const own = Math.random().toString(36).slice(2, 12).padEnd(8, '0');
  const say = (word: string) => cast.send(`${MARK} ${own} ${word}`);
  const ears = new Map<(from: string, text: string | null) => void, ((no: Blind) => void) | undefined>(), others = new Map<string, { text: string; heard: number }>();
  let blind: Blind = '';
  let now: string | null = null, stop: (() => void) | null = null, timer: ReturnType<typeof setInterval> | undefined, soon: ReturnType<typeof setTimeout>[] = [], answer: ReturnType<typeof setTimeout> | undefined, ticked = 0, said = 0;
  /** In place of what was still to be said before. */
  const repeat = (word: string) => { for (const t of soon) clearTimeout(t); say(word); soon = TIMES.slice(1).map((ms) => setTimeout(() => say(word), ms)); };
  const tell = (from: string, text: string | null) => { for (const fn of [...ears.keys()]) fn(from, text); };
  const state = (no: Blind) => { if (no === blind) return; blind = no; for (const fn of [...ears.values()]) fn?.(no); };
  const heard = (all: string) => {
    if (typeof all !== 'string' || all.length > LONGEST + 50) return;
    const m = /^syndroo1 ([a-z0-9]{1,32}) (who|off|is ([^]+))$/.exec(all);
    if (!m || m[1] === own) return;
    const [, from, word, text] = m;
    // Not everybody at once.
    if (word === 'who') { if (now !== null) answer ??= setTimeout(() => { answer = undefined; if (now !== null) say(`is ${now}`); }, Math.random() * 200); return; }
    if (!ears.size) return;
    const was = others.get(from);
    if (word === 'off') { if (was) { others.delete(from); tell(from, null); } return; }
    if (!was && others.size >= MOST) return;
    others.set(from, { text, heard: performance.now() });
    if (was?.text !== text) tell(from, text);
  };
  const tick = () => {
    const at = performance.now();
    // This device stood still. What the others said meanwhile is still to come.
    if (at - ticked > 3000) { for (const o of others.values()) o.heard = at; if (ears.size) say('who'); }
    ticked = at;
    if (now !== null && at - said >= AGAIN - 50) { said = at; say(`is ${now}`); }
    for (const [from, o] of others) if (at - o.heard > GONE) { others.delete(from); tell(from, null); }
  };
  /** Nothing runs and nobody listens while nothing is shown and nobody looks. */
  const settle = () => {
    const on = now !== null || ears.size > 0;
    if (on && !stop) { ticked = performance.now(); stop = cast.on(heard, state); timer = setInterval(tick, 1000); }
    if (!on && stop) { stop(); stop = null; clearInterval(timer); blind = ''; }
  };
  return {
    show(text) {
      if (text === now) return;
      now = text;
      settle();
      said = performance.now();
      repeat(text === null ? 'off' : `is ${text}`);
    },
    look(fn, state) {
      // Each call has a place of its own, also with the same function.
      const ear = (from: string, text: string | null) => fn(from, text);
      for (const [from, o] of others) fn(from, o.text);
      if (blind) state?.(blind);
      ears.set(ear, state);
      settle();
      for (const ms of TIMES) setTimeout(() => { if (ears.has(ear)) say('who'); }, ms);
      return () => { ears.delete(ear); if (!ears.size) others.clear(); settle(); };
    },
  };
}

/** For trying it out: between tabs of one browser on one site, and within a page. Goes with `meetTabs`. */
export function aroundTabs(name = 'syndroo-lan'): Around {
  const line = new BroadcastChannel(`${name}/around`);
  // In Node and Bun it would keep the program from ending.
  (line as { unref?(): void }).unref?.();
  return aroundCast({
    send: (text) => line.postMessage(text),
    on(fn) { const hear = (e: MessageEvent) => fn(e.data); line.addEventListener('message', hear); return () => line.removeEventListener('message', hear); },
  });
}
