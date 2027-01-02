// Keys for the buttons in panels: with real keys and touches in Chrome, and a gamepad made of numbers.
import { build } from 'esbuild';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };

const code = (await build({ stdin: { resolveDir: '.', contents: `
import { Choice, Controls, Guide, Menu, Settings, Shell, Shortcuts } from './src';
const w = window as any, q = (s: string) => document.querySelector<HTMLElement>(s)!;
w.clicks = [];
addEventListener('click', (e) => { const b = (e.target as Element).closest('button'); if (b) w.clicks.push(b.id || b.dataset.value || b.textContent); }, true);
if (w.alone) {
  let open = true;
  const controls = new Controls({ restart: { keys: ['KeyG'], pad: ['r2'] } }, { on: () => !open });
  const keys = new Shortcuts(controls, { open: () => (open ? q('#bad') : null), back: () => { open = false; } });
  const menu = new Menu(controls.pad, () => (open ? q('#bad') : null), () => keys.back());
  q('#bad').hidden = false;
  Object.assign(w, { keys, step: () => { controls.read(); menu.read(0.016); return open; }, reopen: () => { open = true; } });
} else {
  const settings = new Settings('t-set', {}), guide = new Guide({ rows: () => [{ what: 'jump', acts: 'jump' }], resetKey: 'KeyR', resetPad: 'west' });
  const shell = new Shell({ title: q('#title'), heroes: q('#heroes'), shop: q('#shop'), upgrade: q('#upgrade'), paused: q('#paused'), done: q('#done') }, { jump: { keys: ['Space'], pad: ['south'] } }, {
    during: ['upgrade'], front: () => guide.front ?? settings.front, back: () => { if (!guide.close()) settings.close(); },
  });
  guide.attach(shell); settings.attach(q('#settings'), shell.controls);
  const hero = new Choice(q('#hero'), { of: ['fox', 'bear', 'owl', 'cat'], may: (h) => h !== 'owl' });
  const level = new Choice(q('#level'), { of: [1, 2, 3], key: (n) => 'Digit' + n });
  for (const [id, to] of Object.entries({ start: 'play', toheroes: 'heroes', toshop: 'shop', again: 'play', leave: 'title' })) q('#' + id).onclick = () => shell.show(to as any);
  q('#set').onclick = () => settings.open();
  Object.assign(w, { shell, step: () => { shell.read(0.016); const s = { now: shell.now, focus: document.activeElement?.id ?? '', hero: hero.value, level: level.value, vol: (q('#vol') as HTMLInputElement).value, front: shell.front?.id || (shell.front ? 'guide' : ''), clicks: w.clicks.splice(0).join(), jump: shell.controls.down('jump') }; shell.controls.flush(); return s; } });
}
`, loader: 'ts' }, bundle: true, format: 'iife', write: false })).outputFiles[0].text;
// Without the line for phones the page is 980 pixels wide there, and in WebKit a tap lands somewhere else.
const html = `<!doctype html><meta name="viewport" content="width=device-width"><style>body{margin:0}[hidden]{display:none!important}button{min-width:40px;min-height:30px}</style><body data-hints>
<section id="title" data-fit data-close="OK"><button id="start" data-first>Start</button><div id="hero" data-fold="Hero" data-once data-hot="KeyE" data-hot-less="KeyQ" data-hot-pad="r1" data-hot-pad-less="l1"></div><div id="level"></div>
<button id="toheroes" data-hot="KeyH" data-hot-pad="west">Heroes</button><button id="set" data-hot="KeyT" data-hot-pad="view">Settings</button><button id="help" data-guide-open data-hot-act="guide"></button><button id="off" data-hot="KeyX" disabled>Off</button></section>
<section id="heroes" hidden><button id="toshop" data-hot="KeyB" data-hot-pad="north">Shop <kbd id="shopkey" data-hint-of></kbd></button><button id="heroback" data-back>Back</button><input id="name"><input id="vol" type="range" min="0" max="9" value="5" data-hot="KeyV" data-hot-less="KeyC"><input id="tick" type="checkbox"></section>
<section id="shop" hidden><kbd id="far" data-hint-of="buy"></kbd><button id="buy" data-hot="KeyY">Buy</button><button id="shopback" data-back>Back</button></section>
<section id="upgrade" hidden><button id="one" data-hot="KeyP">1</button></section>
<section id="paused" hidden><button id="on" data-first data-back data-hot-act="pause">On</button><button id="restart" data-hot="KeyR">Restart</button></section>
<section id="done" hidden><button id="again" data-first data-hot="KeyR" data-hot-pad="west">Again</button><button id="leave" data-back="own">Leave</button></section>
<section id="settings" hidden><button id="mute" data-set="muted" data-hot="KeyN">Mute</button><button id="setclose" data-do="close" data-first>Close</button></section>
<section id="bad" hidden><button id="a" data-first data-hot="KeyG" data-hot-pad="up">a</button><button id="b" data-hot="KeyG KeyS">b</button><button id="c" data-hot="r" data-hot-pad="triangle">c</button><button id="e" data-hot="KeyK" data-hot-act="restart">e</button><textarea id="text" style="display:block;width:90%;height:150px"></textarea><div id="behind"><button id="d">d</button></div><div id="fake" role="button">fake</div></section>`;

const browser = await chromium.launch();
const wrong = [];
const open = async (how = {}, alone = false) => {
  const page = await (await browser.newContext({ viewport: { width: 700, height: 500 }, ...how })).newPage();
  page.on('pageerror', (e) => wrong.push(String(e)));
  await page.route('http://game.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await page.addInitScript((alone) => { window.alone = alone; window.gamepad = null; navigator.getGamepads = () => [window.gamepad]; }, alone);
  await page.goto('http://game.test/');
  await page.addScriptTag({ content: code });
  await page.evaluate(() => window.step());
  return page;
};
const page = await open(), { keyboard } = page;
const step = (p = page) => p.evaluate(() => window.step());
const run = (f, a) => page.evaluate(f, a);
const go = async (s) => { await run((s) => window.shell.show(s), s); await step(); };
const is = (name, got, want) => check(name, Object.entries(want).every(([k, v]) => JSON.stringify(got[k]) === JSON.stringify(v)), JSON.stringify(got));
const key = async (k) => { await keyboard.press(k); return step(); };
const hints = (...ids) => run((ids) => Object.fromEntries(ids.map((id) => { const e = document.getElementById(id); return [id, `${e.dataset.hintLess ?? ''}|${e.dataset.hint ?? ''}`]; })), ids);
const wrongs = (also = {}) => run((also) => window.shell.check(also).map((t) => `${t.what} ${t.on} ${t.of.map((e) => e.id || e.dataset.value || e.textContent).join('+')} ${t.code ?? ''}`.trim()), also);

// ---- keys ----
is('the hints are there', await hints('hero', 'toheroes', 'help', 'off', 'start'), { hero: 'Q|E', toheroes: '|H', help: '|O', off: '|X', start: '|' });
check('and the button of the guide does not say its key twice', (await page.textContent('#help')) === 'Controls', await page.textContent('#help'));
await key('ArrowDown');
is('a key chooses the next one and the focus stays', await key('KeyE'), { hero: 'bear', focus: 'start', clicks: 'bear' });
is('past one that is locked', await key('KeyE'), { hero: 'cat' });
is('and round', await key('KeyE'), { hero: 'fox' });
is('or the one before', await key('KeyQ'), { hero: 'cat' });
is('one of several can have a key of its own', await key('Digit3'), { level: 3, focus: 'start' });
is('what is locked stays so', await key('KeyX'), { clicks: '' });
is('what is not open hears nothing', await key('KeyB'), { now: 'title', clicks: '' });
await keyboard.press('Control+KeyH'); is('a shortcut of the browser is none of these', await step(), { now: 'title' });
check('the title is as it should be', !(await wrongs()).length, JSON.stringify(await wrongs()));
is('a key opens a screen', await key('KeyH'), { now: 'heroes', clicks: 'toheroes' });
is('and another one from there', await key('KeyB'), { now: 'shop' });
check('a place of its own gets the name', (await page.textContent('#far')) === 'Y' && (await page.textContent('#shopkey')) === 'B' && (await hints('buy')).buy === '|');
is('Escape goes back to the one before, to the same button', await key('Escape'), { now: 'heroes', focus: 'toshop', clicks: 'shopback' });
await page.click('#toshop'); await page.click('#shopback'); is('so does a click', await step(), { now: 'heroes' });
await page.focus('#name'); await keyboard.type('bcv'); is('a field keeps its letters', { ...(await step()), v: await page.inputValue('#name') }, { now: 'heroes', v: 'bcv', vol: '5' });
await page.focus('#vol'); is('a slider goes a step', await key('KeyV'), { vol: '6' }); is('and back', await key('KeyC'), { vol: '5' });
is('the arrows to the side are its own', await key('ArrowRight'), { vol: '6', focus: 'vol' });
await page.focus('#tick'); is('the other fields let keys through', await key('KeyB'), { now: 'shop' });
await key('Escape'); is('and back to the title', await key('Escape'), { now: 'title', focus: 'toheroes' });

is('settings open', await key('KeyT'), { front: 'settings' }); is('with their own keys', { ...(await step()), m: await page.getAttribute('#mute', 'aria-pressed') }, { front: 'settings' });
await key('KeyN'); check('which work', (await page.getAttribute('#mute', 'aria-pressed')) === 'true'); is('their button says how to go back', await hints('setclose'), { setclose: '|Esc' });
check('and nothing is wrong', !(await wrongs()).length, JSON.stringify(await wrongs()));
is('the ones behind do nothing', await key('KeyH'), { now: 'title', front: 'settings' }); is('Escape closes them', await key('Escape'), { now: 'title', front: '', focus: 'set' });
is('the guide opens and closes', await key('KeyO'), { front: 'guide' }); check('with nothing wrong in it', !(await wrongs()).length, JSON.stringify(await wrongs())); is('by Escape', await key('Escape'), { front: '' });

await go('play'); is('in a round they are the game\'s', await key('KeyH'), { now: 'play' });
await key('KeyP'); is('the pause says its key', await hints('on', 'restart'), { on: '|P', restart: '|R' }); is('and goes on once', await key('KeyP'), { now: 'play', clicks: '' });
await go('upgrade'); check('a command under a shortcut is found', (await wrongs()).includes('twice keys one KeyP'), JSON.stringify(await wrongs()));
is('and the one in the panel is heard', await key('KeyP'), { now: 'upgrade', clicks: 'one' }); is('without a way back Escape pauses', await key('Escape'), { now: 'paused' }); await key('Escape'); is('and then goes on there', await step(), { now: 'upgrade' });
await go('done'); is('at the end Escape presses what leads back', await key('Escape'), { now: 'title', clicks: 'leave' });

// The key that opened something is still down.
await go('done'); await keyboard.down('KeyR'); await keyboard.down('KeyR'); is('a held key presses once', await step(), { now: 'play' }); await keyboard.up('KeyR');
await go('title');
await run(() => { document.getElementById('toheroes').dataset.hot = 'KeyJ'; }); await step(); is('a key that is changed in the page counts at once', await hints('toheroes'), { toheroes: '|J' });
check('asked for, it names what has none', JSON.stringify((await wrongs({ bare: true })).filter((t) => t.startsWith('bare'))) === JSON.stringify(['bare pad 1', 'bare pad 2', 'bare pad 3']), JSON.stringify(await wrongs({ bare: true })));

// ---- folded ----
await page.setViewportSize({ width: 300, height: 130 }); await run(() => new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d))));
const folded = () => run(() => ({ folded: 'folded' in document.getElementById('hero').dataset, open: 'unfolded' in document.getElementById('hero').dataset, hint: document.querySelector('[data-unfold=hero]')?.dataset.hint }));
is('a part that is folded gives its key to the button', await folded(), { folded: true, open: false, hint: 'E' });
await key('KeyE'); is('which opens it', await folded(), { open: true }); const was = (await step()).hero; await key('KeyE'); is('and there it goes on, without closing', { ...(await folded()), other: (await step()).hero !== was }, { open: true, other: true });
await key('Escape'); is('until Escape', await folded(), { open: false });
await page.setViewportSize({ width: 700, height: 500 }); await run(() => new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d))));

// ---- gamepad ----
await run(() => { window.gamepad = { id: 'DualSense (Vendor: 054c Product: 0ce6)', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; });
const press = async (i) => { await run((i) => { window.gamepad.buttons[i] = { pressed: true, value: 1 }; }, i); const s = await step(); await run((i) => { window.gamepad.buttons[i] = { pressed: false, value: 0 }; }, i); await step(); return s; };
await go('title'); const first = (await step()).hero;
const second = await press(5); check('a shoulder button chooses', second.hero !== first, JSON.stringify([first, second, await folded()])); is('and the hints are its own', await hints('hero', 'toheroes', 'help'), { hero: 'L1|R1', toheroes: '|□', help: '|△' });
is('another opens a screen', await press(2), { now: 'heroes' }); is('whose way back is named', await hints('heroback'), { heroback: '|○' });
await run(() => document.getElementById('vol').focus()); is('the cross moves a slider', await press(14), { vol: '5', focus: 'vol' });
is('the back button goes back', await press(1), { now: 'title' }); is('the guide opens once', await press(3), { front: 'guide' }); is('and closes', await press(3), { front: '' });
await go('play'); await press(9); is('the pause', await hints('on'), { on: '|Options' }); await press(1); is('goes on', await step(), { now: 'play', jump: false });

// ---- hints that come while the mouse is down ----
await go('title'); const at = await page.locator('#toheroes').boundingBox(), x = at.x + at.width / 2, y = at.y + at.height / 2;
await page.mouse.move(x, y); await press(13); const pad = await hints('toheroes');
await page.mouse.down(); await step(); is('while it is down they stay', await hints('toheroes'), pad);
await page.mouse.up(); await page.waitForTimeout(150); is('so that the button is still there', await step(), { now: 'heroes' }); await go('title'); is('and then they change', await hints('toheroes'), { toheroes: '|J' });

// ---- touch ----
const phone = await open({ hasTouch: true, isMobile: true });
check('the page is as wide as the phone', (await phone.evaluate(() => innerWidth)) === 700);
check('on a phone no keys are shown', (await phone.locator('#title [data-hint], #title [data-hint-less]').count()) === 0);
// In WebKit a tap is over before its click has arrived.
for (const [id, to] of [['toheroes', 'heroes'], ['toshop', 'shop'], ['shopback', 'heroes']]) { await phone.tap(`#${id}`); await phone.waitForFunction((to) => window.shell.now === to, to, { timeout: 5000 }).catch(async () => check(`a finger on ${id} leads to ${to}`, false, JSON.stringify(await phone.evaluate((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [window.step(), document.body.dataset.device, r.x, r.y, r.width, r.height]; }, id)))); }
is('and one goes back with a finger', await step(phone), { now: 'heroes' });

// ---- alone, and what is wrong ----
const bad = await open({}, true);
const found = await bad.evaluate(() => window.keys.check().map((t) => `${t.what} ${t.on} ${t.of.map((e) => e.id).join('+')} ${t.code ?? ''}`.trim()));
for (const t of ['twice keys a+b KeyG', 'taken keys b KeyS', 'taken pad a up', 'unknown keys c r', 'unknown pad c triangle', 'lost keys fake', 'lost pad fake', 'lost keys d', 'back touch bad']) check(`it finds: ${t}`, found.includes(t), JSON.stringify(found));
check('and nothing else, save for the action', found.filter((t) => !/^(twice keys a\+b|taken|unknown|lost keys (fake|d)|lost pad fake|back)/.test(t)).length === 0, JSON.stringify(found));
await bad.keyboard.press('Escape'); check('without a Shell, Escape goes back as well', (await step(bad)) === false);
await bad.evaluate(() => { window.reopen(); window.keys.close(); window.clicks.length = 0; }); await bad.keyboard.press('KeyK'); check('closed, it hears nothing more', (await bad.evaluate(() => window.clicks.length)) === 0);

check('nothing went wrong', !wrong.length, wrong.join(' | '));
await browser.close();
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
