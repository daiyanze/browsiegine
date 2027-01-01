// The engine on its own: it imports nothing from outside, and the sample built on it can
// walk, jump, break and put back pages it has never seen. Needs
// `bun examples/hop/build.mjs` and `bun test/make-fixtures.mjs`.
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
};

const outside = [];
const imports = (dir, allowed) => {
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.ts'))) {
    const text = readFileSync(`${dir}/${f}`, 'utf8');
    for (const m of text.matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/g)) if (!allowed.test(m[1])) outside.push(`${dir}/${f}: ${m[1]}`);
    if (/browsiege|\bchrome\./i.test(text)) outside.push(`${dir}/${f}: mentions the game or the extension`);
  }
};
imports('src', /^\.\/\w+$/);
imports('src/solid', /^(\.\/\w+|\.\.\/(pace|picture)|three(\/(webgpu|tsl))?)$/);
imports('examples/hop', /^\.\.\/\.\.\/src$/);
check('the engine and the sample stand alone', !outside.length, outside.join('; '));

const script = readFileSync('examples/hop/out/extension/hop.js', 'utf8');
const pages = { '/': 'examples/hop/out/index.html', '/article.html': 'test/fixtures/article.html', '/heavy.html': 'test/fixtures/heavy.html' };
const server = createServer((req, res) => {
  const file = pages[req.url];
  res.writeHead(file ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' });
  res.end(file ? readFileSync(file) : '');
});
await new Promise((r) => server.listen(0, r));
mkdirSync('test/out', { recursive: true });
const browser = await chromium.launch();

for (const url of Object.keys(pages)) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`http://localhost:${server.address().port}${url}`);
  const html = () => page.evaluate(() => document.documentElement.outerHTML);
  const state = () => page.evaluate(() => window.__hop.state());
  const until = (what, arg) => page.waitForFunction(what, arg, { timeout: 8000 }).then(() => true, () => false);
  const before = await html();
  if (url === '/') await page.click('#go');
  else await page.evaluate(script);
  check(`${url} starts and lands`, await until(() => window.__hop.state().ready), JSON.stringify(await state()));
  const s0 = await state();
  check(`${url} has stars`, s0.stars >= 6, `${s0.stars} on ${s0.blocks} blocks`);

  // Two jumps must carry at least as far as the placing of the stars counts on.
  const rise = await page.evaluate(async () => {
    const { p } = window.__hop;
    const from = p.y;
    let top = from;
    const press = () => dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', cancelable: true }));
    const frame = () => new Promise(requestAnimationFrame);
    press();
    let twice = false;
    for (let i = 0; i < 240; i++) {
      await frame();
      top = Math.min(top, p.y);
      if (!twice && p.vy > -40) { twice = true; press(); }
      if (twice && p.vy > 0) break;
    }
    return from - top;
  });
  check(`${url} two jumps reach high enough`, rise >= 165, Math.round(rise) + ' px');

  // Drop onto the middle of a heading and slam through it.
  const target = await page.evaluate(() => {
    const { map, p } = window.__hop;
    const b = map.blocks.find((o) => o.role === 'heading' && o.alive && o.y > 500);
    p.x = b.x + b.w / 2;
    p.y = b.y - 120;
    p.vy = 0;
    p.on = null;
    p.floor = p.slam = false;
    return b.id;
  });
  await page.keyboard.down('s');
  const broke = await until((id) => window.__hop.broken.some((b) => b.id === id), target);
  await page.keyboard.up('s');
  // It falls over first, and a slow machine takes its time for that.
  await until((id) => getComputedStyle(window.__hop.map.blocks.find((b) => b.id === id).el).visibility === 'hidden', target);
  const hidden = await page.evaluate((id) => getComputedStyle(window.__hop.map.blocks.find((b) => b.id === id).el).visibility, target);
  check(`${url} slams through a heading`, broke && hidden === 'hidden', hidden);
  // Playwright hides carets by default, which leaves an empty style on every input.
  await page.screenshot({ path: `test/out/hop${url === '/' ? '' : '-' + url.slice(1, -5)}.png`, caret: 'initial' }); // hiding carets leaves an empty style on inputs
  await page.keyboard.press('r');
  await until(() => !window.__hop.state().broken);
  const back = await page.evaluate((id) => { const b = window.__hop.map.blocks.find((o) => o.id === id); return [getComputedStyle(b.el).visibility, b.alive].join(); }, target);
  check(`${url} R puts it back`, back === 'visible,true', back);

  // Every star can be collected where it hangs.
  await page.evaluate(async () => {
    const h = window.__hop;
    for (const s of h.stars) {
      h.p.x = h.starX(s);
      h.p.y = s.on.y - 4;
      h.p.on = null;
      h.p.floor = false;
      h.p.vy = 0;
      for (let i = 0; i < 6 && !s.got; i++) await new Promise(requestAnimationFrame);
    }
  });
  const s1 = await state();
  check(`${url} all stars count`, s1.got === s1.stars, `${s1.got}/${s1.stars}`);
  await page.keyboard.press('Escape');
  await until(() => !window.__hop);
  const after = await html();
  let i = 0;
  while (i < before.length && before[i] === after[i]) i++;
  check(`${url} Esc leaves the page as it was`, after === before, after === before ? '' : `${before.slice(i - 40, i + 60)} became ${after.slice(i - 40, i + 60)}`);
  check(`${url} no errors`, !errors.length, errors.join('; '));
  await page.close();
}

// A phone: the left half steers, a tap on the right jumps.
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const page = await phone.newPage();
await page.goto(`http://localhost:${server.address().port}/`);
await page.tap('#go');
await page.waitForFunction(() => window.__hop.state().ready);
await page.touchscreen.tap(320, 500);
check('phone: a tap on the right jumps', await page.waitForFunction(() => window.__hop.p.vy < 0, null, { timeout: 2000 }).then(() => true, () => false));
await page.waitForTimeout(900);
check('phone: has stars', (await page.evaluate(() => window.__hop.state())).stars >= 6);
const x0 = (await page.evaluate(() => window.__hop.state())).x;
const cdp = await phone.newCDPSession(page);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 80, y: 600 }] });
await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 120, y: 600 }] });
await page.waitForTimeout(300);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
const x1 = (await page.evaluate(() => window.__hop.state())).x;
check('phone: the left half steers', x1 > x0 + 20, `${Math.round(x0)} to ${Math.round(x1)}`);
await page.screenshot({ path: 'test/out/hop-phone.png' });
await page.touchscreen.tap(300, 30);
check('phone: a tap on the top bar ends it', await page.waitForFunction(() => !window.__hop, null, { timeout: 2000 }).then(() => true, () => false));

await browser.close();
server.close();
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
