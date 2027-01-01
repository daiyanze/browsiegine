// The page's side. The game and its mods run together in one frame that is cut off from everything else. It has
// no origin, so it sees neither this page nor what the site keeps, and its policy lets it load nothing. What no policy can forbid in
// today's browsers is WebRTC, so a mod could still tell others what is in the frame: never put a secret there.
import type { ModFile } from './file';

export interface Problem {
  /**
   * `mod`: it is left out, or the function that failed is not called any more, and the game goes on.
   * `game`: an error in the game's own code. `stuck`: nothing has answered for a while, most likely an endless loop.
   * `left`: the frame tried to become another page and was closed.
   */
  why: 'mod' | 'game' | 'stuck' | 'left';
  /** The name of the mod's file, or ''. */
  mod: string;
  /** Where in the mod, such as `drops.coin.speed`, or ''. */
  at: string;
  text: string;
  /** In the mod's file, counted from 1. */
  line?: number;
}
export interface FrameOptions {
  /** The code of the game, all in one: what a bundler makes of it. */
  script: string;
  /** What stands in the body before the game starts, with its <style>. */
  html?: string;
  mods?: ModFile[];
  /** For the game: settings, the best result so far, pictures as Blobs. Mods can read it too, so nothing secret. */
  data?: unknown;
  /** For screen readers. */
  title?: string;
  /** What the game says with `door.say`. A mod can say it just as well, so check it. */
  onSay?(said: unknown): void;
  /** Show it as text, never as markup: it may contain anything. */
  onProblem?(p: Problem): void;
  /** Addresses that other frames on this page may show. All others are blocked until the page is closed. */
  frames?: string[];
}

const POLICY = "default-src 'none'; script-src 'unsafe-inline' data: 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data: blob:; form-action 'none'; base-uri 'none'";
/**
 * Runs in the frame before all else: waits for the game, answers when asked, and tells of errors that nobody caught.
 * The mods come as addresses of their own, because Safari keeps to itself what is wrong with a script that has
 * none. They are only read here, `Door` runs them: in a function, so that two can use the same names, and all on
 * one line with the text, so that lines are counted right.
 */
const FIRST = `(() => {
  const up = parent, tell = (m) => up.postMessage(m, '*');
  let all, now = -1;
  const wrong = (text, file, line, stack) => {
    const m = /syndroo-mod-(\\d+)\\.js(?:.*?:(\\d+):\\d+)?/.exec(file + '\\n' + stack), n = now >= 0 ? now : m ? +m[1] : -1, mod = n >= 0 && all.mods[n];
    tell(mod ? { syndroo: 'problem', why: 'mod', mod: mod.name, at: '', text, line: line || (m && +m[2]) || undefined } : { syndroo: 'problem', why: 'game', mod: '', at: '', text });
  };
  addEventListener('error', (e) => { if (e.message) wrong(e.message, e.filename, e.lineno, e.error && e.error.stack); });
  addEventListener('unhandledrejection', (e) => wrong(String(e.reason), '', 0, e.reason && e.reason.stack));
  addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== up || !d) return;
    if (d.syndroo === 'ping') tell({ syndroo: 'here' });
    if (d.syndroo !== 'open' || all) return;
    all = globalThis.syndrooFrame = { data: d.data, mods: d.mods, code: [] };
    const add = (o) => document.head.append(Object.assign(document.createElement('script'), o));
    Promise.all(d.mods.map((m, n) => m.script && new Promise((onload) => {
      const text = '/*syndroo-mod-' + n + '.js*/syndrooFrame.code[' + n + '] = function () { ' + m.text + '\\n};\\n//# sourceURL=syndroo-mod-' + n + '.js';
      // A site with strict rules may forbid that. Then without the address.
      add({ onload, onerror: () => { now = n; add({ textContent: text }); now = -1; onload(); }, src: 'data:text/javascript;charset=utf-8,' + encodeURIComponent(text.toWellFormed()) });
    }))).then(() => add({ type: 'module', textContent: d.script }));
  });
})()`;

/** Seconds without an answer until it counts as stuck. A big game needs a moment to start. */
const PATIENCE = 8;
/** A mod that fails again and again must not bury the page. */
const MOST_PROBLEMS = 100;

/**
 * A frame could still go to another address and take along what it knows, or show a false page there. Only the
 * page around it can forbid that, and only for all of its frames.
 */
function lock(frames: string[]): void {
  if (document.head.querySelector('meta[data-syndroo-frames]')) return;
  const m = document.createElement('meta');
  m.httpEquiv = 'Content-Security-Policy';
  m.content = `frame-src ${frames.join(' ') || "'none'"}`;
  m.dataset.syndrooFrames = '';
  document.head.append(m);
}

/** Starts the game with its mods inside of `box`, which it fills. */
export class ModFrame {
  readonly element: HTMLIFrameElement;
  private timer = 0;
  private asked = 0;
  private told = 0;
  private stopped = false;
  /** For `shareRoom`: what the frame says to the room, and null when it stops. @internal */
  onRoom: ((m: object | null) => void) | null = null;

  constructor(box: HTMLElement, private o: FrameOptions) {
    lock(o.frames ?? []);
    const f = (this.element = document.createElement('iframe'));
    f.title = o.title ?? '';
    f.setAttribute('sandbox', 'allow-scripts allow-pointer-lock');
    f.allow = 'autoplay; gamepad; fullscreen';
    f.style.cssText = 'display:block;width:100%;height:100%;border:0';
    f.srcdoc = `<!doctype html><html lang="${document.documentElement.lang.replace(/[^\w-]/g, '')}"><head><meta http-equiv="Content-Security-Policy" content="${POLICY}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><script>${FIRST}</script></head><body>${o.html ?? ''}</body></html>`;
    let loaded = false;
    f.addEventListener('load', () => {
      if (loaded) { this.problem({ why: 'left', mod: '', at: '', text: 'the frame tried to become another page' }); return this.stop(); }
      loaded = true;
      this.post({ syndroo: 'open', script: o.script, mods: o.mods ?? [], data: o.data });
      // Keys go to whoever has the focus.
      this.focus();
    });
    addEventListener('message', this.hear);
    addEventListener('focus', this.focus);
    box.append(f);
    // From the very start: after an endless loop, a browser may put the next frame where the loop still runs.
    this.timer = window.setInterval(() => this.ask(), 1000);
  }

  /** Arrives at what the game gave to `door.onTell`. */
  tell(data: unknown): void { this.post({ syndroo: 'tell', data }); }
  /** Takes the frame away, with all that runs in it. */
  stop(): void {
    this.stopped = true;
    clearInterval(this.timer);
    removeEventListener('message', this.hear);
    removeEventListener('focus', this.focus);
    this.element.remove();
    this.onRoom?.(null);
  }

  /** @internal */
  post(m: object): void { this.element.contentWindow?.postMessage(m, '*'); }
  /** Not while the player is typing somewhere else on the page. */
  private focus = (): void => { const a = document.activeElement; if (!a || a === document.body || a === this.element) this.element.focus(); };
  /** By the count of questions, not by the clock: if the page itself stood still, nobody could have answered. */
  private ask(): void {
    if (document.hidden) { this.asked = 0; return; }
    if (this.asked++ === PATIENCE) this.problem({ why: 'stuck', mod: '', at: '', text: `no answer for ${PATIENCE} seconds` });
    this.post({ syndroo: 'ping' });
  }
  private problem(p: Problem): void { if (!this.stopped && this.told++ < MOST_PROBLEMS) this.o.onProblem?.(p); }
  private hear = (e: MessageEvent): void => {
    const m = e.data as Record<string, unknown> | null;
    if (e.source !== this.element.contentWindow || typeof m !== 'object' || !m) return;
    if (m.syndroo === 'here') this.asked = 0;
    else if (m.syndroo === 'room') { if (m.m && typeof m.m === 'object') this.onRoom?.(m.m); }
    else if (m.syndroo === 'say') this.o.onSay?.(m.said);
    else if (m.syndroo === 'problem') {
      const s = (v: unknown, most: number) => (typeof v === 'string' ? v.slice(0, most) : '');
      const p: Problem = { why: m.why === 'mod' ? 'mod' : 'game', mod: s(m.mod, 200), at: s(m.at, 200), text: s(m.text, 1000) };
      if (Number.isInteger(m.line) && (m.line as number) > 0) p.line = m.line as number;
      this.problem(p);
    }
  };
}
