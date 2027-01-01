// The engine imports nothing from outside, only its solid part knows three.js, and the parts that
// need no page do what they say.
import { build } from 'esbuild';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra === '' ? '' : `  ${extra}`}`); };
const files = readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.ts')).map((f) => join('src', f));
{
  const odd = [], solid = [], lan = [];
  for (const f of files) for (const [all, m] of readFileSync(f, 'utf8').matchAll(/(?:^import type [^']*|from|import)\s*\(?\s*'([^']*)'/gm)) {
    const inner = f.startsWith('src/solid/');
    if (/^three(\/(webgpu|tsl))?$/.test(m) ? !inner : !m.startsWith('.') || relative('src', join(dirname(f), m)).startsWith('..')) odd.push(`${f}: ${m}`);
    if (!inner && /solid/.test(m)) solid.push(`${f}: ${m}`);
    // What is only a type brings no code along.
    if (!f.startsWith('src/lan/') && !all.startsWith('import type ') && /\blan\b/.test(m)) lan.push(`${f}: ${m}`);
  }
  check('nothing comes from outside, and only the solid part knows three.js', files.length > 20 && !odd.length, odd.join(' | '));
  check('the flat part does not bring the solid one along', !solid.length, solid.join(' | '));
  check('nothing brings playing together along unasked', !lan.length, lan.join(' | '));
}

// Just enough of a page for the parts that ask for one.
let frames = [];
const store = new Map();
Object.assign(globalThis, {
  requestAnimationFrame: (f) => frames.push(f), cancelAnimationFrame: () => { frames = []; },
  matchMedia: () => ({ matches: false }),
  localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { if (k === 'full') throw new Error('full'); store.set(k, v); } },
});
const page = new EventTarget();
globalThis.addEventListener = page.addEventListener.bind(page);
globalThis.removeEventListener = page.removeEventListener.bind(page);
globalThis.dispatchEvent = page.dispatchEvent.bind(page);
const res = await build({ entryPoints: ['src/index.ts'], bundle: true, format: 'esm', write: false });
globalThis.window = globalThis;
globalThis.innerWidth = globalThis.innerHeight = 100;
const { Synth, Loop, Keys, Pad, onPress, Bits, Moves, pictureAt, Notice, atEdge, Rng, Tween, ease, Camera, keep, keepText, kept, keptText, Grid, NO_WAY, autoSharp, picture } = await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].contents).toString('base64'));
{
  let n = 0;
  const loop = new Loop((dt) => loop.steps(dt, () => n++));
  const at = (t) => { const f = frames; frames = []; for (const g of f) g(t); };
  loop.start(); at(1000); at(1100);
  check('a tenth of a second is six steps', n === 5 || n === 6, String(n));
  at(9000);
  check('a page that was away does not leap', n <= 12, String(n));
  const had = n; loop.rest(); at(20000);
  check('nor after a pause', n === had);
  check('the rest lies between two steps', loop.between >= 0 && loop.between < 1);
}
{
  // Screens are never quite exact, and none may lose a picture because of it.
  const rate = (hz, fps) => {
    let drawn = 0, sum = 0, t = 1000, wide = 0;
    picture.fps = fps;
    const loop = new Loop((dt) => { drawn++; sum += dt; wide = Math.max(wide, dt); });
    loop.start();
    for (let i = 0; i < hz * 20; i++) { t += 1000 / hz + (i % 2 ? 0.2 : -0.2); const f = frames; frames = []; for (const g of f) g(t); }
    loop.stop(); picture.fps = 0;
    return { fps: drawn / 20, secs: sum, wide };
  };
  for (const [hz, fps, want] of [[60, 60, 60], [59.94, 60, 59.94], [60.3, 60, 60.3], [120, 60, 60], [144, 60, 60], [90, 60, 60], [120, 30, 30], [120, 0, 120]]) {
    const r = rate(hz, fps);
    check(`a screen of ${hz} Hz shows ${want} when ${fps || 'all'} are wanted, and time runs as fast`, Math.abs(r.fps - want) < 0.3 && Math.abs(r.secs - 20) < 0.1 && r.wide < 2.2 / (fps || hz), JSON.stringify(r));
  }
}
{
  // Devices that are made up: what the rules take, what all pixels at full sharpness take, and how long the screen needs for a picture at least.
  globalThis.devicePixelRatio = 2;
  const device = (secs, on, { stage = false, draws = () => true } = {}) => {
    const said = []; let t = 1000, blank = 0, empty = false;
    const size = () => { empty = true; said.push(+picture.eased.toFixed(2)); };
    addEventListener('resize', size);
    autoSharp();
    const loop = new Loop(() => { if (draws(t / 1000 - 1)) empty = false; else if (loop.due(false)) empty = false; if (empty) blank++; });
    loop.start();
    const steady = [];
    while (t < 1000 + secs * 1000) {
      const { rules = 3, pixels, beat = 1000 / 60 } = on(t / 1000 - 1), f = frames; frames = [];
      t += Math.ceil(Math.max(rules, pixels * (picture.scale() / 2) ** 2) / beat - 1e-6) * beat;
      for (const g of f) g(t);
      steady.push(picture.eased);
    }
    loop.stop(); removeEventListener('resize', size);
    const at = (share) => steady.filter((v) => Math.abs(v - share) < 0.01).length / steady.length, last = picture.eased;
    autoSharp(false);
    return { said, last, at, blank, after: picture.scale() };
  };
  const quick = device(120, () => ({ pixels: 8 }));
  check('a quick device stays sharp', !quick.said.length, quick.said.join());
  const slow = device(600, () => ({ pixels: 20 }));
  check('one that is a little slow is drawn a step less sharp, and seldom tried sharper', slow.at(0.8) > 0.95 && slow.said.length < 15, slow.said.join());
  const slower = device(600, () => ({ pixels: 30 }));
  check('one that is slower goes further down', slower.at(0.64) > 0.8, slower.said.join());
  const weak = device(300, () => ({ pixels: 300 }));
  check('and never below half', Math.min(...weak.said) === 0.5, weak.said.join());
  const saving = device(600, () => ({ pixels: 5, beat: 1000 / 30 }));
  check('a phone that saves its battery with 30 pictures a second is sharp again after seconds', saving.at(1) > 0.99 && saving.last === 1, saving.said.join());
  const rules = device(600, () => ({ rules: 25, pixels: 5 }));
  check('and so is a game whose rules take long', rules.at(1) > 0.95 && rules.last === 1, rules.said.join());
  const hot = device(900, (s) => ({ pixels: s > 60 && s < 200 ? 22 : 12 }));
  check('once it has cooled down it is sharp again', hot.said.includes(0.8) && hot.last === 1, hot.said.join());
  check('the canvas is never shown empty', ![slow, slower, weak, saving, rules, hot].some((r) => r.blank));
  check('turned off, all is sharp at once', slower.after === 2 && weak.after === 2);
  const still = device(300, () => ({ pixels: 20 }), { draws: (s) => s < 5 });
  check('what stands still and is not drawn says nothing about the pace', still.said.join() === '0.8', still.said.join());
  picture.fps = 30;
  const wanted = device(60, () => ({ pixels: 5 }));
  picture.fps = 0;
  check('fewer pictures because the player wants fewer are not slow', !wanted.said.length, wanted.said.join());
  delete globalThis.devicePixelRatio;
}
{
  let moves = true, drawn = 0, t = 0;
  const loop = new Loop(() => { if (loop.due(moves)) drawn++; });
  /** So many frames of 10 ms, and how many of them were drawn. */
  const run = (n) => { drawn = 0; for (let i = 0; i < n; i++) { const f = frames; frames = []; t += 10; for (const g of f) g(t); } return drawn; };
  loop.start();
  check('what moves is drawn every time', run(100) === 100);
  moves = false;
  check('what stands still is drawn for half a second more', run(100) === 50, String(drawn));
  check('and then no longer', run(1000) === 0);
  for (const e of ['resize', 'click', 'keydown']) { page.dispatchEvent(new Event(e)); const n = run(200); check(`but again after a ${e}`, n > 40 && n < 60, String(n)); }
  moves = true; check('and at once when it moves', run(3) === 3);
  moves = false; run(100); loop.stop(); page.dispatchEvent(new Event('resize')); loop.start();
  check('stopped, it hears nothing', run(100) === 0, String(drawn));
}
{
  const g = new Grid(20, 12);
  g.fill(10, 0, 1, 11, 3);
  g.fill(4, 4, 2, 2, 1);
  const way = g.way(18.5, 1.5), at = (x, z) => way.far[z * 20 + x];
  check('a new way knows nothing yet', at(2, 1) === NO_WAY && !way.done);
  let n = 0;
  while (!way.done && n < 1000) { g.work(20); n++; }
  check('it is worked out a part at a time', n > 5 && n < 40, `${n} parts`);
  check('and goes around the wall', at(2, 1) > 20 * 5 && at(12, 1) < 7 * 7 && at(10, 1) === NO_WAY && at(4, 4) === NO_WAY);
  const p = { x: 2.5, z: 1.5 };
  for (let i = 0; i < 400 && Math.hypot(p.x - 18.5, p.z - 1.5) > 0.3; i++) { const [x, z] = g.next(way, p.x, p.z) ?? [18.5, 1.5], d = Math.hypot(x - p.x, z - p.z) || 1; p.x += ((x - p.x) / d) * Math.min(d, 0.2); p.z += ((z - p.z) / d) * Math.min(d, 0.2); g.push(p, 0.3, 0); }
  check('whoever follows it arrives', Math.hypot(p.x - 18.5, p.z - 1.5) <= 0.3);
  {
    let odd = 0;
    // `straight` goes along its three lines by itself, and has to say what `cast` says.
    for (let i = 0; i < 2000; i++) {
      const [a, b, c, e] = [(i * 7.31) % 20, (i * 3.77) % 12, i % 5 ? (i * 5.13) % 20 : (i * 7.31) % 20, (i * 9.91) % 12], d = Math.hypot(c - a, e - b), ux = (c - a) / d, uz = (e - b) / d;
      const free = d < 1e-3 || [-0.33, 0, 0.33].every((s) => g.cast(a - uz * s, 0.1, b + ux * s, ux, 0, uz, d) >= d - 1e-3);
      if (free !== g.straight(a, b, c, e)) odd++;
    }
    check('a straight way is one that no ray along it is stopped on', odd === 0, `${odd} of 2000`);
  }
  const far = at(2, 1);
  g.fill(10, 1, 1, 1, 0); g.work();
  check('a hole in the wall is a shorter way', way.done && at(2, 1) < far && at(2, 1) === 16 * 5);
  {
    // A wall falls or rises every few steps, much faster than all ways can be worked out.
    const g = new Grid(60, 40), ways = [[57, 2], [57, 37], [30, 20], [2, 37]].map(([x, z]) => g.way(x + 0.5, z + 0.5)), p = { x: 2.5, z: 2.5 };
    g.work();
    let still = 0, lost = 0, end = 0, redone = new Set(), was = ways.map((w) => w.far);
    for (let i = 0; i < 1200 && !end; i++) {
      if (i % 5 === 0) { const x = 10 + ((i * 7) % 40), z = 1 + ((i * 3) % 37); if (Math.hypot(x - p.x, z - p.z) > 3) g.set(x, z, g.at(x, z) ? 0 : 3); }
      g.work(300);
      ways.forEach((w, k) => { if (w.far !== was[k]) { was[k] = w.far; redone.add(k); } if (!w.done) lost++; });
      const to = g.next(ways[0], p.x, p.z), x = p.x, z = p.z;
      if (to) { const d = Math.hypot(to[0] - x, to[1] - z) || 1; p.x += ((to[0] - x) / d) * Math.min(d, 0.1); p.z += ((to[1] - z) / d) * Math.min(d, 0.1); g.push(p, 0.3, 0); }
      if (Math.hypot(p.x - x, p.z - z) < 0.01) still++;
      if (Math.hypot(p.x - 57.5, p.z - 2.5) < 0.5) end = i;
    }
    check('nobody stops while walls fall and rise', end > 0 && still < 5 && !lost, `${still} steps still, arrived after ${end}`);
    check('and every way is worked out anew in turn', redone.size === 4, `${redone.size} of 4`);
    g.work();
    const again = new Grid(60, 40); again.high.set(g.high);
    const fresh = again.way(57.5, 2.5); again.work();
    check('until all are right again', ways[0].far.every((v, k) => v === fresh.far[k]));
  }
  check('walls stop a shot, low things only a low one', !g.clear(8.5, 1, 5.5, 14.5, 1, 5.5) && g.clear(2.5, 1.2, 4.5, 8.5, 1.2, 4.5) && !g.clear(2.5, 0.5, 4.5, 8.5, 0.5, 4.5) && g.clear(8.5, 1, 1.5, 14.5, 1, 1.5));
  check('one stands on top of what one has reached', g.floor(4.5, 4.5, 0.3, 1.02) === 1 && g.floor(4.5, 4.5, 0.3, 0.5) === 0);
  for (let i = 0; i < 200; i++) g.way((i % 9) + 0.5, 11.5);
  check('nobody gets over the edge', g.at(-1, 3) === Infinity && g.over(3, 12.2) === Infinity);
}
{
  let on = true;
  const keys = new Keys({ KeyA: 'left', KeyD: 'right', ArrowRight: 'right' }, () => on);
  const press = (type, code) => page.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code }));
  press('keydown', 'KeyA'); press('keyup', 'KeyA');
  check('a press between two steps counts once', keys.down('left') && (keys.flush(), !keys.down('left')));
  press('keydown', 'KeyA'); press('keydown', 'KeyD');
  check('the later of two sides counts', keys.axis('left', 'right') === 1);
  press('keyup', 'KeyD'); keys.flush();
  check('a held key is not pressed again', keys.down('left') && !keys.hit('left') && (press('keydown', 'ArrowRight'), press('keyup', 'ArrowRight'), keys.hit('right')) && (keys.flush(), !keys.hit('right')));
  check('and then the other again', keys.axis('left', 'right') === -1);
  keys.clear(); on = false; press('keydown', 'KeyD');
  check('no keys while the game is off', !keys.down('right'));
}
{
  // A gamepad made of numbers, the way a browser shows one.
  const real = { id: '045e-028e Xbox 360 Controller', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  const other = { ...real, index: 1, mapping: '', buttons: [{ pressed: true, value: 1 }] };
  let pads = [null, real, other], on = true, said = [];
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => pads } });
  globalThis.document = { hidden: false };
  const pad = new Pad({ south: 'jump', r2: 'fire', l1: 'fire' }, () => on, (lost) => said.push(lost));
  const set = (i, v) => { real.buttons[i] = { pressed: v > 0.5, value: v }; };
  pad.read();
  check('a gamepad at rest, or one with unknown buttons, does nothing', !pad.active && !said.length);
  set(0, 1); pad.read(); set(0, 0); pad.read(); pad.read();
  check('a press waits for the next step, however many pictures come first', pad.active && pad.hit('jump') && pad.down('jump') && (pad.flush(), !pad.hit('jump') && !pad.down('jump')));
  set(7, 0.4); pad.read(); pad.flush(); set(7, 0.25); pad.read();
  const still = pad.down('fire'); set(7, 0.1); pad.read();
  check('a trigger does not flutter', still && !pad.hit('fire') && !pad.down('fire'));
  on = false; set(0, 1); pad.read(); const command = pad.pressed('south'); on = true; pad.read();
  check('what was down before the game listened does not count', command && !pad.pressed('south') && !pad.down('jump'));
  set(0, 0); pad.read(); set(0, 1); pad.read(); pad.flush(); const before = pad.down('jump'); pad.clear(); pad.read();
  check('nor what was down before a clear', before && !pad.down('jump'));
  set(0, 0); real.axes = [0.1, 0.1, 0.7, 0.7]; pad.read();
  check('sticks have a middle and an edge', pad.left.x === 0 && pad.left.y === 0 && Math.abs(Math.hypot(pad.right.x, pad.right.y) - 1) < 1e-9);
  page.dispatchEvent(new Event('keydown')); const gone = !pad.active; real.axes = [0, 0, 0, 0]; pad.read();
  const quiet = !pad.active; set(3, 1); pad.read(); set(3, 0);
  check('the keyboard takes over, until the gamepad is used again', gone && quiet && pad.active && said.join() === 'false,false,false', said.join());
  const caps = (id) => { real.id = id; pad.read(); return pad.fill('{south} {yes} {no} {l2} {lstick} {n}'); };
  check('each maker has its own names', caps('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)') === 'A A B LT Ⓛ {n}' && caps('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)') === '✕ ✕ ○ L2 Ⓛ {n}' && caps('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)') === 'B A B ZL Ⓛ {n}');
  said = []; pads = [null, null]; pad.read(); pad.read();
  check('one that is gone says so once', said.join() === 'true' && !pad.active && pad.right.x === 0);
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => { throw new Error('no'); } } });
  pad.read(); pad.close();
  check('a page that forbids gamepads does no harm', !pad.active);
}
{
  let n = 0;
  onPress(() => n++);
  const press = (more) => page.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyP', ...more }));
  press({}); press({ repeat: true }); press({ ctrlKey: true });
  check('a command runs once for each press, and not with the browser\'s own keys', n === 1);
}
{
  const bits = new Bits('#000');
  const seen = [];
  bits.act(0.2, (g, k) => seen.push(+k.toFixed(2)), 0.08);
  for (let i = 0; i < 8; i++) bits.draw({ save() {}, restore() {} }, 0.05);
  bits.clear();
  bits.add({ kind: 'dot', x: 0, y: 0, vx: 100, drag: 3, spin: 2, t: 9 });
  let last; const more = new Bits('#000', { me: (g, b) => { last = { ...b }; } });
  more.add({ kind: 'me', x: 0, y: 0, vx: 100, drag: 3, spin: 2, t: 9 });
  for (let i = 0; i < 3; i++) more.draw({}, 0.1);
  check('a bit slows down and turns', Math.abs(last.x - (10 + 7 + 4.9)) < 1e-9 && Math.abs(last.turn - 0.6) < 1e-9 && bits.count === 1);
  more.draw({}, 0);
  check('and stands still while the game waits', Math.abs(last.x - 21.9) < 1e-9);
  check('a drawing begins after its wait and ends in time', seen.join() === '0.1,0.35,0.6,0.85', seen.join());
}
{
  const all = { stand: { show: [0] }, walk: { show: [1, 0, 2, 0] }, hit: { show: [3, 4], secs: [0.2, 0.1] }, fall: { show: [5, 6], once: true } };
  const run = (m, n, dt = 0.05, pace = 1) => Array.from({ length: n }, () => { m.step(dt, pace); return m.picture; }).join('');
  const m = new Moves(all, 'stand'), seen = [];
  m.be('walk'); seen.push(m.picture + run(m, 9));
  check('a walk goes round, each picture as long as the others', seen[0] === '1100220011', seen[0]);
  for (let i = 0; i < 4; i++) { m.be('walk'); m.step(0.05); }
  check('to go on walking does not begin the walk anew', m.picture === 2, m.picture);
  m.play('hit');
  const blow = [m.picture + run(m, 5), m.busy, m.now];
  m.be('stand'); m.step(0.05);
  check('a blow covers the walk, each picture with its own time, and ends by itself', blow.join() === '333344,true,hit' && !m.busy && m.now === 'stand' && m.picture === 0, `${blow} ${m.now}`);
  m.play('hit'); m.step(0.1); m.play('hit'); m.step(0.15); const anew = m.picture; m.stop();
  check('a second blow begins anew, and one can be broken off', anew === 3 && m.now === 'stand');
  m.be('fall');
  check('what is done once stays on its last picture', run(m, 40).endsWith('666') && m.now === 'fall');
  m.be('walk');
  check('twice the pace shows twice the pictures', run(m, 4, 0.05, 2) === '0201' && !m.step(0) && m.step(0.1));
  const long = new Moves(all, 'walk'); long.play('hit'); long.step(0.45);
  check('time left over from a blow goes into the walk', long.picture === 0 && long.now === 'walk');
  const exact = Array.from({ length: 80 }, (_, i) => pictureAt(all.walk, i * 0.1)).join('');
  check('no picture is skipped or shown twice by a rounding error', exact === '1020'.repeat(20), exact);
  check('the picture can be asked for by distance, also backwards', [0, 1.5, 4.9, -0.5].map((d) => pictureAt({ show: [7, 8, 9], secs: 1.5 }, d)).join() === '7,8,7,9');
  let said = 0;
  for (const bad of [{ show: [] }, { show: [1, 2], secs: [1] }, { show: [1], secs: 0 }]) try { new Moves({ bad }, 'bad'); } catch (e) { said += e.message.includes('bad'); }
  check('a move without pictures or times is named', said === 3, said);
}
{
  const seen = [], n = new Notice((what) => seen.push(what)), told = () => seen.splice(0).join();
  n.say('wave', 2);
  const first = [told(), n.now, n.left].join(); n.step(1.5); n.say('wood', 2); n.step(1.5);
  const second = [told(), n.now, n.left].join(); n.step(1);
  check('a notice is there at once, gives way to the next and goes away', first === 'wave,wave,2' && second === 'wood,wood,0.5' && seen.length === 1 && seen.pop() === null && n.now === null && n.left === 0, `${first} ${second} ${n.now}`);
  n.say('boss', 2, 3);
  const no = n.say('wood', 9, 2), same = n.say('boss two', 2, 3), more = n.say('down', 1, 4);
  check('what matters less does not wipe out what matters more', !no && same && more && told() === 'boss,boss two,down' && n.now === 'down' && n.left === 1);
  n.step(1);
  check('and may come once that is gone', n.say('wood', 1) && told() === ',wood');
  n.after('a', 1); n.after('b', 1, 2); n.say('key', 1);
  n.step(1.25);
  const a = [told(), n.left].join(); n.step(2);
  check('what waits comes in turn, and no time is lost between', a === 'key,a,0.75' && told() === 'b,' && n.now === null, a);
  n.after('at once', 1); n.after('later', 1); n.clear(); n.step(5); n.clear();
  check('clear takes all of it', told() === 'at once,' && n.now === null);
  n.say('stays', Infinity); n.step(1e6);
  check('one without an end stays', n.now === 'stays' && n.left === Infinity);
  const deep = new Notice((what) => { if (what === 'one') deep.say('two', 1); });
  deep.say('one', 5);
  check('a notice may be answered with another', deep.now === 'two' && deep.left === 1);
}
{
  const view = { x: 10, y: 20, w: 200, h: 100 }, at = (...a) => { const e = atEdge(...a); return e && [e.x, e.y, e.turn * 180 / Math.PI].map((v) => +v.toFixed(3)).join(); };
  check('no arrow to what is in sight, up to the rim', [[110, 70], [10, 20], [210, 120]].every(([x, y]) => at(x, y, view) === null));
  check('an arrow lies on the rim and points there', at(410, 70, view) === '210,70,0' && at(110, -500, view) === '110,20,-90' && at(-90, 70, view) === '10,70,180' && at(310, 170, view) === '210,120,26.565', [at(410, 70, view), at(310, 170, view)].join(' '));
  check('it can start from somebody', at(300, 70, view, { x: 60, y: 70 }) === '210,70,0' && at(60, 300, view, { x: 60, y: 50 }) === '60,120,90' && at(230, 40, view, { x: 190, y: 120 }) === '210,80,-63.435', at(230, 40, view, { x: 190, y: 120 }));
  const rng = new Rng(3), some = () => rng.next() * 1200 - 500, near = (a, b) => Math.abs(a - b) < 1e-9;
  let odd = '';
  for (let i = 0; i < 5000; i++) {
    const x = some(), y = some(), from = i % 2 ? { x: some(), y: some() } : undefined, e = atEdge(x, y, view, from);
    if (e && !(e.x > 10 - 1e-9 && e.x < 210 + 1e-9 && e.y > 20 - 1e-9 && e.y < 120 + 1e-9 && Number.isFinite(e.turn) && (near(e.x, 10) || near(e.x, 210) || near(e.y, 20) || near(e.y, 120)))) odd = JSON.stringify([x, y, from, e]);
  }
  check('it is always on the rim, also for somebody outside', !odd, odd);
  check('what just leaves has its arrow right there', Math.abs(atEdge(210.001, 90, view).y - 90) < 0.01);
}
{
  const names = Object.keys(ease), leap = (f) => { let most = 0; for (let i = 0; i < 1000; i++) most = Math.max(most, Math.abs(f((i + 1) / 1000) - f(i / 1000))); return most; };
  check('every ease begins at 0, ends at 1 and never leaps', names.length === 7 && names.every((n) => ease[n](-1) === 0 && ease[n](0) === 0 && ease[n](1) === 1 && ease[n](9) === 1 && leap(ease[n]) < 0.02), names.map((n) => leap(ease[n]).toFixed(3)).join());
  check('what pops up goes a little too far', Math.max(...Array.from({ length: 99 }, (_, i) => ease.back(i / 99))) > 1.05);
  const v = new Tween(10);
  v.to(20, 1, ease.line, 0.5);
  const a = [v.step(0.4), v.step(0.35), v.step(0)];
  v.to(0, 1, ease.line);
  const b = [v.now, v.step(0.5), v.done, v.step(9), v.done];
  check('a number waits, goes, and turns round without a leap', a.join() === '10,12.5,12.5' && b.join() === '12.5,6.25,false,0,true', `${a} | ${b}`);
  v.to(1, 0.2).after(0, 0.2, ease.line, 1);
  const c = [v.step(0.2), v.step(1), +v.step(0.1).toFixed(6), v.step(1)];
  v.step(5); v.after(8, 1, ease.line);
  check('one way after another, however long it rested in between', c.join() === '1,1,0.5,0' && v.step(0.5) === 4, `${c}`);
  check('no time at all is there at once', new Tween().to(3, 0).step(0) === 3 && new Tween(4).to(9, 1).set(5).step(1) === 5);
}
{
  const log = [];
  let made = 0;
  const node = (what) => ({ what, frequency: { setValueAtTime: (v) => log.push(v), exponentialRampToValueAtTime() {} }, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (to) => to, start: () => log.push(what), stop() {} });
  globalThis.AudioContext = class { state = 'running'; currentTime = 5; sampleRate = 8; destination = {}; constructor() { made++; } createOscillator() { return node('tone'); } createGain() { return node('gain'); } createBiquadFilter() { return node('filter'); } createBufferSource() { return node('air'); } createBuffer(_, n) { return { getChannelData: () => new Float32Array(n) }; } close() { return Promise.resolve(); } };
  const s = new Synth({ boom: [['hiss', 900, 80, 0.5, 0.2], ['sine', 110, 30, 0.5, 0.1]] });
  s.play('boom'); const quiet = !log.length;
  s.wake(); s.play('boom'); s.play('boom');
  check('air and a tone sound together, once', quiet && log.join() === '900,air,110,tone', log.join());
  s.close(); s.play('boom'); s.wake(); s.play('boom');
  check('sound can end and begin anew', made === 2 && log.length === 8);
}
{
  store.set('bad', '{'); store.set('odd', '7'); keep('full', { b: 2 }); keep('fine', { a: 1 });
  check('what is kept, broken or refused does no harm', kept('fine').a === 1 && [kept('bad'), kept('odd'), kept('none')].every((v) => !Object.keys(v).length));
  check('what the browser refuses is remembered until the page closes', kept('full').b === 2 && keptText('none') === '' && (keepText('full', 'abc'), keptText('full') === 'abc'));
}
{
  const cam = new Camera(1000, 500); cam.scale = 2;
  cam.x = 5000; cam.y = -9; cam.frame(400, 800);
  check('the camera stays in the world', cam.x === 800 && cam.y === 250 && cam.ox === -1200);
  cam.shake(10); cam.shake(3); const strong = Math.abs(cam.off(1)[0]) > 8; cam.settle(1);
  check('a shake fades', strong && cam.off(1)[0] === 0);
}
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
