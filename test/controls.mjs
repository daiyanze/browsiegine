// One set of actions for every way to play: with real keys, a real mouse and touches in Chrome, and a gamepad made of numbers.
import { build } from 'esbuild';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };

const code = (await build({ stdin: { resolveDir: '.', contents: `
import { Controls, Input, Menu, Thumbs, Typing } from './src';
const w = window as any, q = (s: string) => document.querySelector<HTMLElement>(s)!;
w.start = (more: { input?: boolean; save?: string; dash?: boolean } = {}) => {
  w.c?.close();
  w.playing = true; w.told = []; w.runs = 0; w.clicks = 0; w.said = []; w.tilt = null;
  const typing = more.input ? null : (w.typing ??= new Typing(q('#line') as HTMLInputElement, { on: () => w.playing, say: (t) => { w.said.push(t); } }));
  w.c = new Controls<string>({
    jump: { keys: ['Space', 'KeyW'], pad: ['south'] },
    fire: { keys: ['KeyJ', 'Mouse0'], pad: ['r2', 'west'] },
    pause: { keys: ['KeyP'], pad: ['menu'], run: () => { w.runs++; w.playing = !w.playing; } },
    ...(more.dash ? { dash: { keys: ['KeyK'], pad: ['east'] } } : {}),
  }, { on: () => w.playing, thumbs: w.thumbs ??= new Thumbs(q('#pad'), q('#stick'), () => {}), save: more.save, change: (lost) => w.told.push([w.c?.device, lost]), names: { Mouse0: 'Click' }, more: { move: () => w.tilt } });
  w.menu = new Menu(w.c.pad, () => (w.playing ? null : q('#panel')));
  if (more.input) { w.input = new Input(); w.input.attach(); }
};
w.start();
// What a game sees in one picture with one step.
w.step = () => { const { c } = w; c.read(); w.menu.read(0.016); const s = { x: +c.move.x.toFixed(2), y: +c.move.y.toFixed(2), aim: +c.aim.x.toFixed(2), down: ['jump', 'fire', 'pause', 'left', 'right', 'up'].filter((a) => c.down(a)).join(), hit: ['jump', 'fire', 'pause', 'left', 'right', 'up'].filter((a) => c.hit(a)).join() }; c.flush(); return s; };
q('#set').onclick = () => { w.clicks++; w.changed = undefined; w.c.ask('jump').then((v: boolean) => { w.changed = v; }); };
`, loader: 'ts' }, bundle: true, format: 'iife', write: false })).outputFiles[0].text;
const html = `<!doctype html><style>body{margin:0}#pad{position:fixed;left:0;top:100px;width:600px;height:300px;touch-action:none}#stick{position:absolute;left:20px;bottom:20px;width:90px;height:90px}#pad button{position:absolute;right:20px;bottom:20px;width:70px;height:70px}</style>
<input id="name"><input id="line"><div id="panel"><button id="set">Jump</button></div><kbd data-act="jump"></kbd><div id="pad"><div id="stick"><i></i></div><button data-b="jump">J</button><button data-b="pause" style="right:120px">P</button></div>`;

const browser = await chromium.launch();
const wrong = [];
const open = async (how) => {
  const page = await (await browser.newContext({ viewport: { width: 600, height: 400 }, ...how })).newPage();
  page.on('pageerror', (e) => wrong.push(String(e)));
  await page.route('http://game.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await page.addInitScript(() => { window.shaken = []; window.gamepad = null; navigator.getGamepads = () => [window.gamepad]; });
  await page.goto('http://game.test/');
  await page.addScriptTag({ content: code });
  return page;
};
const page = await open({});
const { keyboard, mouse } = page;
const step = (p = page) => p.evaluate(() => window.step());
const run = (f, a) => page.evaluate(f, a);
const is = (name, got, want) => check(name, Object.entries(want).every(([k, v]) => JSON.stringify(got[k]) === JSON.stringify(v)), JSON.stringify(got));

// ---- keys and mouse ----
await keyboard.down('KeyA'); is('a key walks', await step(), { x: -1, y: 0, down: 'left', hit: 'left' });
await keyboard.down('KeyD'); is('of two sides the later one counts', await step(), { x: 1, hit: 'right' });
await keyboard.up('KeyD'); is('and then the other again', await step(), { x: -1, hit: '' });
await keyboard.down('ArrowDown'); is('two ways at once are no faster', await step(), { x: -0.71, y: 0.71 });
await keyboard.up('ArrowDown'); await keyboard.up('KeyA');
await keyboard.press('Space'); is('a press between two pictures counts once', await step(), { hit: 'jump', down: 'jump' }); is('and only once', await step(), { hit: '', down: '' });
await keyboard.press('KeyW'); is('what a game asks for goes before walking', await step(), { y: 0, hit: 'jump' });
await page.evaluate(() => { document.querySelector('#pad').style.pointerEvents = 'none'; });
await mouse.move(300, 60); await mouse.down(); is('the mouse fires', await step(), { hit: 'fire' }); is('for as long as it is held', await step(), { hit: '', down: 'fire' });
await mouse.up(); is('and not after', await step(), { down: '' });
await page.click('#set'); is('a click on a button of the page is not a shot', await step(), { down: '' }); await run(() => { window.c.cancel(); document.activeElement.blur(); });
await keyboard.down('KeyA'); await step(); await keyboard.press('KeyP');
is('a command runs with its key and stops the game', { ...(await step()), runs: await run(() => window.runs) }, { runs: 1, x: 0, down: '' });
await keyboard.press('Space'); await keyboard.press('KeyP'); is('what was held or pressed meanwhile has to be pressed anew', { ...(await step()), runs: await run(() => window.runs) }, { runs: 2, x: 0, down: '' });
await keyboard.up('KeyA');
await run(() => { window.playing = false; }); await page.click('#name'); await keyboard.type('jump');
is('while the game waits, a field gets its letters', { v: await page.inputValue('#name'), runs: await run(() => window.runs) }, { v: 'jump', runs: 2 });
await run(() => { document.activeElement.blur(); window.playing = true; }); await step();
await keyboard.down('KeyA'); await step(); await keyboard.press('Enter'); await keyboard.type(' wp'); is('who types does not play', { ...(await step()), runs: await run(() => window.runs) }, { x: 0, hit: '', runs: 2 });
await keyboard.press('Enter'); await keyboard.up('KeyA'); is('and says it', { said: await run(() => window.said.join()) }, { said: ' wp' });
await run(() => { window.tilt = { x: 0.5, y: 0 }; }); is('another source can walk too', await step(), { x: 0.5 }); await run(() => { window.tilt = null; });
await keyboard.down('KeyA'); await run(() => dispatchEvent(new Event('blur'))); is('a window that is left lets go', await step(), { down: 'left', hit: 'left' }); is('of what was held', await step(), { x: 0, down: '' }); await keyboard.up('KeyA');

// ---- gamepad ----
const PAD = () => { window.gamepad = { id: 'DualSense (Vendor: 054c Product: 0ce6)', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), vibrationActuator: { playEffect: (...a) => { window.shaken.push(a); return Promise.resolve('complete'); } } }; };
const set = (i, v) => run(([i, v]) => { window.gamepad.buttons[i] = { pressed: v > 0.5, value: v }; }, [i, v]);
await run(PAD); await run(() => { window.told = []; });
await set(0, 1); is('a button of the gamepad does the same', await step(), { hit: 'jump', down: 'jump' }); await set(0, 0); await step();
is('and the hints are its own', await run(() => { const { c } = window; c.caps(); return { d: c.device, told: window.told.join(), cap: document.querySelector('[data-act]').textContent, text: c.fill('{jump} {fire} {move} {pause} {left} {n}'), keys: c.cap('fire', 'keys') }; }), { d: 'pad', told: 'pad,false', cap: '✕', text: '✕ R2 Ⓛ Options ← {n}', keys: 'J' });
await run(() => { window.gamepad.axes = [-0.6, 0, 1, 0]; }); const s = await step(); check('the stick walks, slower if pushed less, and counts as a press', s.x < -0.4 && s.x > -0.7 && s.hit === 'left' && s.aim === 1, JSON.stringify(s)); is('but only once', await step(), { hit: '', down: 'left' });
await run(() => { window.gamepad.axes = [0, 0, 0, 0]; }); is('until it is let go', await step(), { x: 0, down: '' });
await set(14, 1); is('so does the cross', await step(), { x: -1, hit: 'left' }); await set(14, 0); await step();
await run(() => window.c.rumble(0.5, 0.1)); is('it shakes', await run(() => ({ s: window.shaken })), { s: [['dual-rumble', { duration: 100, strongMagnitude: 0.5, weakMagnitude: 0.5 }]] });
await set(9, 1); is('its commands are no actions', { ...(await step()), runs: await run(() => window.runs) }, { runs: 3, down: '', hit: '' }); await set(9, 0); await step();

// ---- the player's own choice, first with the gamepad in a menu ----
await run(() => { window.start({ save: 'mine' }); window.playing = false; });
await set(12, 1); await step(); await set(12, 0); await step();
await set(0, 1); await step(); await set(0, 0); await step();
is('a menu asks for a button', await run(() => ({ n: window.clicks, a: window.c.asking })), { n: 1, a: true });
await set(0, 1); await step(); await step(); await set(0, 0); await step();
is('the answer does not press the menu again', await run(() => ({ n: window.clicks, a: window.c.asking, ch: window.changed })), { n: 1, a: false, ch: true });
await run(() => { window.c.ask('jump'); }); await set(7, 1); await step(); await set(7, 0); await step();
is('one that is taken changes places', await run(() => ({ j: window.c.cap('jump', 'pad'), f: window.c.cap('fire', 'pad') })), { j: 'R2', f: '✕' });
await run(() => { window.gamepad = null; window.told = []; }); await step(); is('one that is gone is told of', await run(() => ({ t: window.told.join() })), { t: 'keys,true' });
await page.focus('#set'); await keyboard.press('Enter'); await keyboard.press('Space');
is('a key that is an answer presses nothing', await run(() => ({ n: window.clicks, ch: window.changed, j: window.c.cap('jump', 'keys') })), { n: 2, ch: true, j: 'Space' });
await keyboard.press('Enter'); await keyboard.press('Escape'); is('Escape leaves it as it was', await run(() => ({ n: window.clicks, ch: window.changed, j: window.c.cap('jump', 'keys') })), { n: 3, ch: false, j: 'Space' });
await run(() => { window.c.ask('fire'); }); await keyboard.press('KeyK'); await run(() => { window.playing = true; document.activeElement.blur(); }); await step();
await keyboard.press('KeyK'); is('the new key works', await step(), { hit: 'fire' }); await keyboard.press('KeyJ'); is('and the old one no more', await step(), { hit: '' });
await mouse.move(300, 60); await mouse.down(); is('the mouse stays', await step(), { hit: 'fire' }); await mouse.up();
await run(() => window.start({ save: 'mine', dash: true })); is('it is kept, and a new action does not take it away', await run(() => { const { c } = window; return { f: c.cap('fire', 'keys'), d: c.cap('dash', 'keys'), p: c.cap('jump', 'pad') }; }), { f: 'K', d: '', p: 'RT' });
await run(() => window.c.reset()); await run(() => window.start({ save: 'mine', dash: true })); is('until it is put back', await run(() => { const { c } = window; return { f: c.cap('fire', 'keys'), d: c.cap('dash', 'keys'), p: c.cap('jump', 'pad') }; }), { f: 'J', d: 'K', p: 'A' });
await run(() => { localStorage.setItem('mine', '{"jump":7,"fire":{"keys":[3,"KeyL"],"pad":["nose"]},"gone":{"keys":["KeyA"],"pad":[]}}'); window.start({ save: 'mine' }); });
is('what is broken does no harm', await run(() => { const { c } = window; return { f: c.cap('fire', 'keys'), fp: c.cap('fire', 'pad'), j: c.cap('jump', 'keys'), l: c.cap('left', 'keys') }; }), { f: 'L', fp: '', j: 'Space', l: 'A' });

// ---- on somebody else's page ----
await run(() => window.start({ input: true })); await keyboard.down('KeyD'); is('it works in front of an Input', await step(), { x: 1, down: 'right' }); await keyboard.up('KeyD'); is('which keeps nothing down', await step(), { x: 0, down: '' });
await run(() => window.input.detach());
await run(() => window.c.close()); await keyboard.press('KeyP'); is('once closed it hears nothing', await run(() => ({ r: window.runs })), { r: 0 });

// ---- touch ----
const phone = await open({ hasTouch: true, isMobile: true });
const cdp = await phone.context().newCDPSession(phone);
const touch = (type, ...at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at.map(([x, y, id]) => ({ x, y, id })) });
is('a phone begins with touch', await phone.evaluate(() => ({ d: window.c.device, cap: window.c.cap('jump') })), { d: 'touch', cap: '' });
await touch('touchStart', [100, 300, 1]); await touch('touchMove', [160, 300, 1]);
is('a thumb walks', await step(phone), { x: 1, y: 0, hit: 'right' });
await touch('touchStart', [160, 300, 1], [545, 345, 2]); is('the other one jumps', await step(phone), { x: 1, hit: 'jump', down: 'jump,right' }); is('once', await step(phone), { hit: '', down: 'jump,right' });
await touch('touchEnd', [545, 345, 2]); is('and lets go', await step(phone), { x: 1, down: 'right' });
await touch('touchEnd'); is('of everything', await step(phone), { x: 0, down: '' });
await phone.touchscreen.tap(545, 345); is('a short tap counts once', await step(phone), { hit: 'jump' }); is('and is over', await step(phone), { hit: '', down: '' });
await phone.touchscreen.tap(445, 345); is('a command has a button too', { ...(await step(phone)), r: await phone.evaluate(() => window.runs) }, { r: 1, down: '' });
await phone.evaluate(() => { window.playing = true; }); await step(phone); await phone.touchscreen.tap(300, 60); is('a tap beside it is not a click of the mouse', await step(phone), { down: '' });
await phone.keyboard.press('KeyA'); is('a keyboard on a tablet is noticed', await phone.evaluate(() => ({ d: window.c.device })), { d: 'keys' });

check('nothing went wrong', !wrong.length, wrong.join(' | '));
await browser.close();
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
