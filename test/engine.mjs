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
  for (const f of files) for (const [, m] of readFileSync(f, 'utf8').matchAll(/(?:from|import)\s*\(?\s*'([^']*)'/g)) {
    const inner = f.startsWith('src/solid/');
    if (/^three(\/(webgpu|tsl))?$/.test(m) ? !inner : !m.startsWith('.') || relative('src', join(dirname(f), m)).startsWith('..')) odd.push(`${f}: ${m}`);
    if (!inner && /solid/.test(m)) solid.push(`${f}: ${m}`);
    if (!f.startsWith('src/lan/') && /\blan\b/.test(m)) lan.push(`${f}: ${m}`);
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
const res = await build({ entryPoints: ['src/index.ts'], bundle: true, format: 'esm', write: false });
globalThis.window = globalThis;
globalThis.innerWidth = globalThis.innerHeight = 100;
const { Synth, Loop, Keys, Pad, onPress, Bits, Camera, keep, keepText, kept, keptText, Grid, NO_WAY } = await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].contents).toString('base64'));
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
