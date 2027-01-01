// One of several buttons: with a real mouse, real keys and touches in Chrome, and a gamepad made of numbers.
import { build } from 'esbuild';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };
const is = (name, got, want) => check(name, Object.entries(want).every(([k, v]) => JSON.stringify(got[k]) === JSON.stringify(v)), JSON.stringify(got));

const code = (await build({ stdin: { resolveDir: '.', contents: `
import { Choice, Shell } from './src';
const w = window as any, q = (s: string) => document.querySelector<HTMLElement>(s)!;
Object.assign(w, { open: 1, zh: false, haul: false, host: true, list: ['fox', 'bear'], log: [] });
const shell = new Shell({ title: q('#title'), paused: q('#paused'), done: q('#done') }, {});
const pic = (v: string) => { const i = document.createElement('i'); i.textContent = v[0]; return i; };
const hero = new Choice<string>(q('#heroes'), { of: () => w.list, save: 'hero', draw: (v) => [pic(v), '!'], name: (v) => 'the ' + v, change: (v, hand) => { w.log.push(v + (hand ? '' : ' by itself')); hero.show(); }, press: (v) => { w.log.push('press ' + v); }, twice: (v) => { w.log.push('twice ' + v); } });
const level = new Choice(q('#levels'), { of: [1, 2, 3], was: w.was, may: (n) => n <= w.open, draw: (n, b) => { b.className = b.disabled ? 'locked' : ''; return (w.zh ? '第' : 'Level ') + n; } });
const side = new Choice(q('#sides'), { of: ['two', 'four', 'solo'], usual: 'four', may: (v) => w.host && !(w.haul && v === 'solo'), change: (v, hand) => { w.log.push(v + (hand ? '' : ' by itself')); } });
const sure = new Choice(q('#sure'), { of: [false, true], usual: true });
Object.assign(w, { shell, hero, level, side, sure });
w.look = () => { shell.read(0.016); const of = (id: string) => [...q(id).querySelectorAll('button')].filter((b) => b.dataset.value).map((b) => (b.ariaPressed === 'true' ? '*' : '') + b.textContent + (b.disabled ? '-' : '')).join();
  const log = w.log.join(); w.log = [];
  return { heroes: of('#heroes'), levels: of('#levels'), sides: of('#sides'), sure: of('#sure'), log, values: [hero.value, level.value, side.value, sure.value], focus: (document.activeElement as HTMLElement)?.dataset.value ?? document.activeElement?.id, folded: q('#heroes').getClientRects().length === 0 }; };
`, loader: 'ts' }, bundle: true, format: 'iife', write: false })).outputFiles[0].text;
const html = `<!doctype html><meta name="viewport" content="width=device-width"><style>body{margin:0;font:16px/20px sans-serif}button{width:90px;height:44px;padding:0;border:0}#title>div{display:flex}</style>
<section id="title" data-fit><button id="start" data-first>Start</button><div id="heroes" data-fold="Hero" data-once></div><div id="levels" role="toolbar"></div>
<div id="sides"><b>Sides</b><p><button data-value="two">2</button></p><button data-value="four">4</button><button data-value="solo">All</button><button data-value="gone">8</button></div><div id="sure"></div></section>
<section id="paused" hidden></section><section id="done" hidden></section>`;

const browser = await chromium.launch(), wrong = [];
const open = async (how = {}, was) => {
  const page = await (await browser.newContext({ viewport: { width: 700, height: 500 }, ...how })).newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', (e) => wrong.push(String(e)));
  await page.route('http://game.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await page.addInitScript((was) => { window.was = was; window.gamepad = null; navigator.getGamepads = () => [window.gamepad]; }, was);
  await page.goto('http://game.test/');
  await page.addScriptTag({ content: code });
  return page;
};
const page = await open({}, 'rubbish'), look = (p = page) => p.evaluate(() => window.look());
const after = async (f) => { await page.evaluate(f); return look(); };

// ---- in the beginning ----
is('the first or the usual one is chosen, locked ones are locked', await look(), { heroes: '*f!,b!', levels: '*Level 1,Level 2-,Level 3-', sides: '2,*4,All', sure: 'false,*true', values: ['fox', 1, 'four', true], log: '' });
check('buttons of the page stay where they are, and one that is not in the list goes', await page.evaluate(() => document.querySelector('#sides').innerHTML.replace(/ (type|aria-pressed|disabled)="\w*"/g, '')) === '<b>Sides</b><p><button data-value="two">2</button></p><button data-value="four">4</button><button data-value="solo">All</button>');
check('a picture has a name, and the box is a group unless it is something else', await page.evaluate(() => [document.querySelector('#heroes button').ariaLabel, document.querySelector('#heroes').getAttribute('role'), document.querySelector('#levels').getAttribute('role')].join()) === 'the fox,group,toolbar');

// ---- mouse and keys ----
await page.click('#heroes [data-value=bear] i');
is('a click chooses, also when the picture is drawn anew by it', await look(), { heroes: 'f!,*b!', log: 'press bear,bear' });
await page.click('#heroes [data-value=bear]');
is('one more on the same is only heard', await look(), { log: 'press bear' });
await page.dblclick('#heroes [data-value=fox]');
is('a double click', await look(), { log: 'press fox,fox,press fox,twice fox' });
await page.click('#levels [data-value="2"]', { force: true });
is('a locked one is not chosen', await look(), { values: ['fox', 1, 'four', true] });
await page.focus('#heroes [data-value=fox]'); await page.keyboard.press('ArrowRight');
is('an arrow only goes there', await look(), { focus: 'bear', values: ['fox', 1, 'four', true] });
await page.keyboard.press('Enter');
is('Enter chooses, and the focus stays', await look(), { focus: 'bear', heroes: 'f!,*b!' });

// ---- what changes around it ----
await page.evaluate(() => { window.open = 2; window.zh = true; window.level.show(); }); await page.click('#levels [data-value="2"]');
// Safari gives a button no focus when it is clicked.
await page.focus('#levels [data-value="2"]'); await page.evaluate(() => { window.level.show(); });
is('unlocked, in another language', await look(), { levels: '第1,*第2,第3-', focus: '2' });
check('the class of a button follows', await page.evaluate(() => [...document.querySelectorAll('#levels button')].map((b) => b.className).join()) === ',,locked');
is('a value from the game: one in the list is taken, others are not', await after(() => { window.level.value = 1; window.level.value = 3; window.level.value = 9; window.side.value = 'solo'; }), { values: ['bear', 1, 'solo', true], log: 'solo by itself' });
is('where the chosen one no longer may, the usual one takes its place', await after(() => { window.haul = true; window.side.show(); }), { sides: '2,*4,All-', log: 'four by itself' });
is('where nothing may, it stays', await after(() => { window.side.value = 'two'; window.host = false; window.side.show(); }), { sides: '*2-,4-,All-', log: 'two by itself' });
await page.focus('#heroes [data-value=bear]');
is('the list grows in the middle, and the focus stays', await after(() => { window.list = ['fox', 'owl', 'bear']; window.hero.show(); }), { heroes: 'f!,o!,*b!', focus: 'bear', log: '' });
is('the chosen one is gone', await after(() => { window.list = ['fox', 'owl']; window.hero.show(); }), { heroes: '*f!,o!', log: 'fox by itself' });

// ---- the next visit ----
await page.click('#heroes [data-value=owl]'); await page.reload(); await page.evaluate(() => { localStorage.old = localStorage.hero; }); await page.addScriptTag({ content: code });
is('one that is no longer there is not taken from what was kept', await look(), { heroes: '*f!,b!', log: '' });
await page.click('#heroes [data-value=bear]'); await page.reload(); await page.addScriptTag({ content: code });
is('the choice is kept', await look(), { heroes: 'f!,*b!' });
is('a game that keeps it itself', await look(await open({}, 1)), { levels: '*Level 1,Level 2-,Level 3-' });
await page.evaluate(() => { window.hero.close(); }); await page.click('#heroes [data-value=fox]');
is('closed, it does nothing', await look(), { heroes: 'f!,*b!', log: '' });

// ---- gamepad ----
const pad = await open(), press = async (n) => { for (const down of [true, false]) { await pad.evaluate(([n, down]) => { window.gamepad = { connected: true, index: 0, id: 'test', mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down && i === n, value: +(down && i === n) })) }; }, [n, down]); await look(pad); } return look(pad); };
await press(13); await pad.evaluate(() => document.querySelector('#heroes [data-value=fox]').focus());
is('the cross only goes there', await press(15), { focus: 'bear', values: ['fox', 1, 'four', true] });
is('the lower button chooses', await press(0), { focus: 'bear', values: ['bear', 1, 'four', true] });

// ---- a finger, in a panel that fits itself ----
const phone = await open({ viewport: { width: 500, height: 230 }, hasTouch: true, isMobile: true });
is('without room it is one button', await look(phone), { folded: true });
await phone.tap('[data-unfold=heroes]'); is('which opens', await look(phone), { folded: false });
await phone.tap('#heroes [data-value=bear] i');
is('a finger chooses, and it closes', await look(phone), { folded: true, values: ['bear', 1, 'four', true] });
check('the button says what is chosen', /b!/.test(await phone.textContent('[data-unfold=heroes]')));

check('no errors', !wrong.length, wrong.join(' | '));
await browser.close();
console.log(failures ? `${failures} failed` : 'all good');
process.exit(failures ? 1 : 0);
