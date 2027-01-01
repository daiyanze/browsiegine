// Panels that fit into the window: in Chrome, with windows of many sizes, real keys and touches.
import { build } from 'esbuild';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };
const is = (name, got, want) => check(name, Object.entries(want).every(([k, v]) => JSON.stringify(got[k]) === JSON.stringify(v)), JSON.stringify(got));

const code = (await build({ stdin: { resolveDir: '.', contents: `
import { Fit, Shell } from './src';
const w = window as any, q = (s: string) => document.querySelector<HTMLElement>(s)!;
w.backs = 0;
w.make = () => { w.fit = new Fit(q('#title')); };
w.shell = () => { w.s = new Shell({ title: q('#title'), paused: q('#paused'), done: q('#done') }, {}, { back: () => { w.backs++; } }); };
for (const b of document.querySelectorAll('[aria-pressed]')) b.addEventListener('click', () => { for (const o of b.parentElement!.children) o.setAttribute('aria-pressed', String(o === b)); });
w.now = () => { const p = q('#title'), seen = (e: Element) => e.getClientRects().length > 0; return {
  fits: p.scrollHeight <= p.clientHeight + 1, tight: p.hasAttribute('data-tight'), parts: [...document.querySelectorAll('[data-fold]')].filter(seen).map((e) => e.id).join(),
  buttons: [...document.querySelectorAll('[data-unfold]')].filter(seen).map((e) => [...e.children].map((c) => c.textContent).filter(Boolean).join('=')).join(), start: seen(q('#start')), close: [...document.querySelectorAll('[data-fold-close]')].filter(seen).map((e) => e.textContent).join(), focus: (document.activeElement as HTMLElement).dataset.unfold ?? document.activeElement!.id, backs: w.backs }; };
`, loader: 'ts' }, bundle: true, format: 'iife', write: false })).outputFiles[0].text;
// Loose it takes 100 + 50 + 3 * 100 and four gaps, tight 40 for the title.
const html = `<!doctype html><meta name="viewport" content="width=device-width"><style>body{margin:0;font:16px/20px sans-serif}h1{margin:0;height:100px}[data-tight] h1{height:40px}button{height:44px;padding:0 8px;border:0}[data-fold]{height:100px;width:200px}#start{height:50px}#pad{padding-top:7px}</style>
<section id="title" data-fit data-close="Done"><h1>Game</h1><button id="start">Start</button>
<div class="wrap"><div id="map" data-fold="Map" data-once><button id="sea" aria-pressed="true">Sea</button><button id="town" aria-pressed="false">Town</button></div></div>
<div id="level" data-fold="Level"><button id="easy" aria-pressed="false">Easy</button><button id="hard" aria-pressed="true" aria-label="Very hard"></button></div>
<div id="help" data-fold="Help">Run.</div></section>
<section id="paused" hidden></section><section id="done" hidden></section>`;

const browser = await chromium.launch(), wrong = [];
const open = async (how, make) => {
  const page = await (await browser.newContext(how)).newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', (e) => wrong.push(String(e)));
  // "ResizeObserver loop" is told to the page only: what the panel does to itself is not to come back to it as another change.
  await page.exposeFunction('told', (m) => { wrong.push(m); });
  await page.addInitScript(() => addEventListener('error', (e) => window.told(e.message)));
  await page.route('http://game.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await page.goto('http://game.test/');
  await page.addScriptTag({ content: code });
  await page.evaluate((m) => window[m](), make);
  return page;
};
/** Two pictures later, when every observer has run. */
const now = (p) => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(window.now())))));
const size = async (p, width, height) => { await p.setViewportSize({ width, height }); return now(p); };

const page = await open({ viewport: { width: 900, height: 700 } }, 'make');
is('with room for everything nothing changes', await now(page), { fits: true, tight: false, parts: 'map,level,help', buttons: '', start: true, close: '' });
is('a little less, and it is only tight', await size(page, 900, 470), { fits: true, tight: true, parts: 'map,level,help', buttons: '' });
is('then the last part becomes a button', await size(page, 900, 380), { fits: true, tight: true, parts: 'map,level', buttons: 'Help', start: true });
is('and the others, which say what is chosen', await size(page, 900, 180), { fits: true, parts: '', buttons: 'Map=Sea,Level=Very hard,Help', start: true });
is('a phone that is turned gets it back', await size(page, 390, 700), { fits: true, tight: false, parts: 'map,level,help', buttons: '' });

await size(page, 900, 180);
await page.click('[data-unfold=level]');
is('a part opens as a page of its own', await now(page), { fits: true, parts: 'level', buttons: '', start: false, close: 'Done', focus: 'hard' });
await page.click('#easy');
is('it stays for more', await now(page), { parts: 'level', close: 'Done' });
await page.click('[data-fold-close]');
is('and leads back to its button', await now(page), { parts: '', buttons: 'Map=Sea,Level=Easy,Help', focus: 'level', close: '' });
await page.click('[data-unfold=map]');
is('a part in a box of its own hides the rest too', await now(page), { parts: 'map', buttons: '', start: false });
await page.click('#town');
is('a choice made once closes it', await now(page), { parts: '', buttons: 'Map=Town,Level=Easy,Help', focus: 'map' });
await page.click('[data-unfold=map]');
is('with room again an open part is just a part', await size(page, 900, 700), { parts: 'map,level,help', buttons: '', start: true, close: '' });
await page.focus('#easy');
is('who was in a part that folds is at its button', await size(page, 900, 180), { focus: 'level' });

await page.evaluate(() => { document.querySelector('#map').dataset.fold = 'Karte'; document.querySelector('#map').dataset.now = 'Strand'; document.querySelector('#title').dataset.close = 'Fertig'; });
is('another language', await now(page), { buttons: 'Karte=Strand,Level=Easy,Help' });
await size(page, 900, 470);
await page.evaluate(() => { document.querySelector('#help').hidden = true; });
is('a part that the game hides needs no button', await size(page, 900, 300), { fits: true, parts: 'map', buttons: 'Level=Easy' });
await page.evaluate(() => { document.querySelector('#help').hidden = false; document.querySelector('h1').insertAdjacentHTML('afterend', '<p style="height:60px;margin:0">More</p>'); });
is('more in the panel, without another size', await now(page), { fits: true, parts: '', buttons: 'Karte=Strand,Level=Easy,Help' });
await page.evaluate(() => window.fit.show(document.querySelector('#map')));
await page.evaluate(() => { document.querySelector('#title').hidden = true; }); await now(page);
await page.evaluate(() => { document.querySelector('#title').hidden = false; });
is('a panel that was closed begins at its first page', await now(page), { parts: '', start: true });
await page.evaluate(() => window.fit.stop());
is('stop puts everything back', await now(page), { tight: false, parts: 'map,level,help', buttons: '' });
check('and leaves nothing behind', await page.evaluate(() => !document.querySelector('[data-folds], [data-folded], [data-away], [data-unfold]')));

check('the styles of the game win', await page.evaluate(() => { const p = document.querySelector('#title'); const s = document.createElement('style'); s.textContent = 'section{gap:3px}'; document.head.append(s); return getComputedStyle(p).gap === '3px' && getComputedStyle(p).position === 'fixed'; }));

// ---- with a Shell ----
const phone = await open({ viewport: { width: 667, height: 200 }, hasTouch: true, isMobile: true }, 'shell');
is('the shell does it by itself', await now(phone), { fits: true, buttons: 'Map=Sea,Level=Very hard,Help' });
await phone.tap('[data-unfold=level]'); is('a finger opens it', await now(phone), { parts: 'level' });
await phone.keyboard.press('Escape'); is('Escape closes it first', await now(phone), { parts: '', start: true, backs: 0 });
await phone.keyboard.press('Escape'); is('and then goes back', await now(phone), { backs: 1 });
await phone.tap('[data-unfold=map]'); await phone.evaluate(() => { window.s.show('play'); window.s.show('title'); });
is('the title begins at its first page after a round', await now(phone), { start: true });

check('no errors', !wrong.length, wrong.join(' | '));
await browser.close();
console.log(failures ? `${failures} failed` : 'all good');
process.exit(failures ? 1 : 0);
