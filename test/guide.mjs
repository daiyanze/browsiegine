// The page that tells which button does what: with real keys, a real mouse and touches in Chrome, and a gamepad made of numbers.
import { build } from 'esbuild';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };
const is = (name, got, want) => check(name, Object.entries(want).every(([k, v]) => JSON.stringify(got[k]) === JSON.stringify(v)), JSON.stringify(got));

const code = (await build({ stdin: { resolveDir: '.', contents: `
import { Controls, Guide, Shell } from './src';
const w = window as any, q = (s: string) => document.querySelector<HTMLElement>(s)!;
Object.assign(w, { alone: true, front: false, may: true, zh: false, changed: 0 });
const guide = (w.guide = new Guide({
  rows: (device) => [
    { what: 'walk', acts: 'move' }, { what: 'jump', acts: 'jump' }, { what: 'shoot', acts: 'fire' }, { what: 'next, last', acts: ['next', 'last'] },
    { what: 'aim', says: { keys: 'Mouse', pad: '{rstick}', touch: 'Right thumb' }[device] }, { what: 'pause', acts: 'pause' },
  ],
  words: () => (w.zh ? { title: '操作', open: '打开' } : {}), when: () => w.may, change: () => { w.changed++; },
}));
const shell = (w.shell = new Shell({ title: q('#title'), pick: q('#pick'), paused: q('#paused'), done: q('#done') }, {
  jump: { keys: ['Space'], pad: ['south'] }, fire: { keys: ['Mouse0'], pad: ['r2'] }, next: { keys: ['KeyE'], pad: ['r1'] }, last: { keys: ['KeyQ'], pad: ['north'] }, ...(w.takes ? { over: { keys: ['KeyO'] } } : {}),
}, { save: 'keys', during: ['pick'], alone: () => w.alone, front: () => guide.front ?? (w.front ? q('#front') : null), back: () => { guide.close(); } }));
guide.attach(shell);
w.look = () => { shell.read(0.016); const s = {
  now: shell.now, going: shell.going, open: !!guide.front, focus: (document.activeElement as HTMLElement)?.dataset.ask ?? document.activeElement?.textContent ?? '', label: q('#help').textContent,
  rows: [...document.querySelectorAll('[data-guide-row]')].map((r) => [...r.children[0].children].map((k) => (k.tagName === 'BUTTON' ? '[' + k.textContent + ']' : k.textContent)).join(' ') + ' ' + r.children[1].textContent),
  hint: q('[data-guide-hint]').hidden ? '' : q('[data-guide-hint]').textContent, jump: shell.controls.down('jump'), fire: shell.controls.down('fire'), last: shell.controls.hit('last'), changed: w.changed,
}; shell.controls.flush(); return s; };
// The same without a Shell.
w.plain = () => {
  guide.detach(); shell.close();
  let on = true; const log: string[] = [];
  const g: Guide = new Guide({ rows: () => [{ what: 'jump', acts: 'jump' }], key: 'KeyU', stop: () => { log.push('stop'); on = false; return () => { log.push('go on'); on = true; }; } });
  const c: Controls<'jump'> = new Controls({ jump: { keys: ['Space'] } }, { on: () => on && !g.front });
  g.attach(c); Object.assign(w, { log, c, g });
};
`, loader: 'ts' }, bundle: true, format: 'iife', write: false })).outputFiles[0].text;
const html = `<!doctype html><meta name="viewport" content="width=device-width"><style>body{margin:0}[hidden]{display:none}</style>
<section id="title"><button id="start" data-first>Start</button><button id="help" data-guide-open></button></section><section id="pick" hidden><button>1</button></section>
<section id="paused" hidden><button id="on">On</button><button data-guide-open></button></section><section id="done" hidden><button>Again</button></section>
<div id="front" hidden></div><button data-b="jump" hidden>Hop</button><button data-b="next" hidden aria-label="Swap"></button>`;

const browser = await chromium.launch(), wrong = [];
const load = async (page) => { await page.goto('http://game.test/'); await page.addScriptTag({ content: code }); };
const open = async (how = {}, before = () => {}) => {
  const page = await (await browser.newContext({ viewport: { width: 700, height: 420 }, ...how })).newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', (e) => wrong.push(String(e)));
  await page.route('http://game.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await page.addInitScript(() => { window.gamepad = null; navigator.getGamepads = () => [window.gamepad]; });
  await page.addInitScript(before);
  await load(page);
  return page;
};
const page = await open(), { keyboard } = page;
const look = (p = page) => p.evaluate(() => window.look());
const run = (f, a) => page.evaluate(f, a);
const go = (s) => run((s) => window.shell.show(s), s);
const KEYS = ['[W] [A] [S] [D] walk', '[Space] jump', '[LMB] shoot', '[E] [Q] next, last', 'Mouse aim', '[P] pause', 'O open this page'];

// ---- opening and closing ----
is('the buttons of the page say how it opens', await look(), { label: 'Controls (O)', open: false, now: 'title' });
await page.click('#help');
is('a button opens it, with the keys as they are', await look(), { open: true, now: 'title', rows: KEYS, focus: 'Done', hint: 'Click a key to change it' });
await keyboard.press('Escape');
is('Escape closes it, on the same page', await look(), { open: false, now: 'title' });
await go('play');
await keyboard.press('KeyO');
is('O opens it in the middle of a round, which stops', await look(), { open: true, now: 'paused', going: false });
await keyboard.press('KeyO');
is('and closes it, and the round goes on', await look(), { open: false, now: 'play', going: true });
await keyboard.press('KeyO'); await keyboard.press('Space');
is('a key that presses its button is not one for the game', await look(), { open: false, now: 'play', jump: false });
await go('pick'); await keyboard.press('KeyO'); await look(); await keyboard.press('KeyO');
is('a screen that belongs to the round is there again as well', await look(), { open: false, now: 'pick' });
await go('play'); await keyboard.press('KeyP'); await page.click('#paused [data-guide-open]'); await page.click('[data-guide-foot] [data-first]');
is('from the pause it leads back to the pause', await look(), { open: false, now: 'paused' });
await run(() => { window.alone = false; }); await go('play'); await keyboard.press('KeyO');
is('with friends the round does not stop for it', await look(), { open: true, going: true });
await run(() => window.shell.show('done')); await keyboard.press('KeyO');
is('and if it ends meanwhile, it has ended', await look(), { open: false, now: 'done' });
await run(() => { window.alone = true; window.may = false; }); await go('play'); await keyboard.press('KeyO');
is('it does not open where the game says no', await look(), { open: false, now: 'play' });
await run(() => { window.may = true; window.front = true; }); await keyboard.press('KeyO');
is('nor over something else that lies in front', await look(), { open: false });
await run(() => { window.front = false; });

// ---- other keys ----
// Safari gives a button no focus when it is clicked, and a script's click gives none anywhere.
await go('title'); await page.click('#help');
await page.evaluate(() => { document.activeElement.blur(); document.querySelector('[data-ask=jump]').click(); });
is('the key that was chosen has the focus, also where a click gives none', await look(), { focus: 'jump' });
await keyboard.press('Escape'); await page.evaluate(() => { guide.close(); });
await go('title'); await page.click('#help');
await page.click('[data-ask=jump]');
is('a click on a key waits for the new one', await look(), { hint: 'Press the new one. Escape keeps the old one', focus: 'jump' });
check('and says so on it', await page.textContent('[data-ask=jump]') === '…');
await keyboard.press('Escape');
is('Escape keeps the old one, and the page stays', await look(), { open: true, rows: KEYS, changed: 0 });
await page.click('[data-ask=jump]'); await keyboard.press('KeyE');
is('the new key is there at once, and the one that had it gets the old one', await look(), { rows: KEYS.map((r) => (/jump/.test(r) ? '[E] jump' : /next/.test(r) ? '[Space] [Q] next, last' : r)), changed: 1, focus: 'jump' });
await page.click('[data-ask=fire]'); await keyboard.press('KeyF');
check('a key comes before the mouse, which stays', (await look()).rows[2] === '[F / LMB] shoot', JSON.stringify((await look()).rows));
await page.click('[data-ask=left]'); await page.mouse.click(5, 5); await keyboard.press('KeyZ');
check('whoever clicks somewhere else does not want another key', (await look()).rows[0] === KEYS[0]);
await page.click('[data-ask=last]'); await keyboard.press('KeyO');
is('even the key that opens it can be given away, and then has another', await look(), { open: true, label: 'Controls (Q)' });
await keyboard.press('KeyQ'); await go('play'); await keyboard.down('KeyE');
is('the game listens to the new key', await look(), { jump: true }); await keyboard.up('KeyE');
await load(page);
is('all of it is there the next time', await look(), { label: 'Controls (Q)' });
await keyboard.press('KeyQ');
check('also on the page', (await look()).rows.join().startsWith('[W] [A] [S] [D] walk,[E] jump,[F / LMB] shoot,[Space] [O] next, last'), JSON.stringify((await look()).rows));
await page.click('[data-guide-foot] :first-child');
is('one button brings the first ones back', await look(), { rows: KEYS, label: 'Controls (O)' });
await run(() => { window.zh = true; window.guide.show(); });
is('it follows the language', await look(), { label: '操作 (O)' }); await run(() => { window.zh = false; window.guide.show(); });

// ---- a gamepad ----
const ORDER = ['south', 'east', 'west', 'north', 'l1', 'r1', 'l2', 'r2', 'view', 'menu', 'l3', 'r3', 'up', 'down', 'left', 'right'];
await run(() => { window.gamepad = { id: 'DualSense Wireless Controller', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; });
const hold = async (b, on) => { await run(([i, on]) => { window.gamepad.buttons[i] = { pressed: on, value: +on }; }, [ORDER.indexOf(b), on]); return look(); };
const press = async (b) => { const s = await hold(b, true); await hold(b, false); return s; };
await press('l1');
is('with a gamepad it shows the buttons of that', await look(), { open: true, rows: ['Ⓛ walk', '[✕] jump', '[R2] shoot', '[R1] [△] next, last', 'Ⓡ aim', '[Options] pause', 'Options △ open this page'], label: 'Controls (△)' });
await press('east');
is('the button that goes back closes it', await look(), { open: false, now: 'title' });
await press('north'); is('the upper one opens it on the title', await look(), { open: true });
await press('north'); is('and closes it', await look(), { open: false });
await go('play'); is('in a round that button is the one of the game', await press('north'), { open: false, last: true, now: 'play' });
await go('pick'); await press('north'); is('and on a screen of its own too', await look(), { open: false });
await go('play'); await press('menu'); await press('north'); is('pause, then the upper one', await look(), { open: true, now: 'paused' });
for (let i = 0; i < 9 && (await look()).focus !== 'jump'; i++) await press('up');
is('the cross leads to the buttons', await look(), { focus: 'jump' });
await press('south'); await press('north');
check('and another one can be chosen, which does not close the page', (await look()).rows.slice(1, 4).join() === '[△] jump,[R2] shoot,[R1] [✕] next, last' && (await look()).open, JSON.stringify(await look()));
await press('east'); await keyboard.press('ArrowDown');
is('back at the keyboard the hints are those of keys', await look(), { label: 'Controls (O)' });

// ---- a touch screen ----
const phone = await open({ viewport: { width: 667, height: 325 }, hasTouch: true, isMobile: true });
is('on a phone the button has no key', await look(phone), { label: 'Controls' });
await phone.tap('#help');
is('there it tells what the fingers do, and nothing of keys', await look(phone), { open: true, rows: ['Hop jump', 'Swap next, last', 'Right thumb aim'], hint: '' });
await phone.tap('[data-guide-foot] [data-first]'); is('and closes', await look(phone), { open: false });
await phone.setViewportSize({ width: 320, height: 240 });
await phone.evaluate(() => { window.gamepad = null; window.guide.open(); });
await phone.evaluate(() => { for (let i = 0; i < 30; i++) document.querySelector('[data-guide-rows]').append(document.querySelector('[data-guide-row]').cloneNode(true)); });
const seen = await phone.evaluate(() => { const r = document.querySelector('[data-guide-foot] [data-first]').getBoundingClientRect(), g = document.querySelector('[data-guide]'); return { button: r.bottom <= innerHeight && r.height >= 44, wide: g.scrollWidth <= g.clientWidth, scrolls: g.scrollHeight > g.clientHeight }; });
is('however much there is, the button that closes it stays in sight', seen, { button: true, wide: true, scrolls: true });

// ---- a game that has the key already, and one without a Shell ----
const other = await open({}, () => { window.takes = true; });
await other.keyboard.press('KeyO');
is('a key that the game uses stays with the game', await look(other), { open: false, label: 'Controls' });
await other.evaluate(() => window.plain());
await other.keyboard.press('KeyU');
is('without a Shell the game stops itself', await other.evaluate(() => ({ log: window.log.join(), open: !!window.g.front, on: window.c.listening })), { log: 'stop', open: true, on: false });
await other.keyboard.press('KeyU');
is('and goes on', await other.evaluate(() => ({ log: window.log.join(), open: !!window.g.front, on: window.c.listening })), { log: 'stop,go on', open: false, on: true });

check('no errors', !wrong.length, wrong.join(' | '));
await browser.close();
process.exit(failures ? 1 : 0);
