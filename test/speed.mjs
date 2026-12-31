// Whether the page that measures a phone, test/phone/speed.ts, goes through all its scenes and says something. How fast a machine
// without a graphics card is does not matter here. Build the docs first.
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');
let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };
const server = createServer((q, a) => { const at = new URL(q.url, 'http://x').pathname; try { const b = readFileSync(`docs/out${at}`); a.writeHead(200, { 'content-type': at.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' }); a.end(b); } catch { a.writeHead(404); a.end(); } });
await new Promise((f) => server.listen(0, f));
const url = `http://localhost:${server.address().port}/speed.html?secs=0.2&minutes=0.01`;
mkdirSync('test/out', { recursive: true });

for (const [name, args] of [['WebGL and WebGPU', ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader']], ['WebGL alone', ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']]]) {
  const browser = await chromium.launch({ args }), wrong = [];
  // The WebKit of the tests has no WebGPU.
  if (args.length > 3 && browser.browserType().name() === 'webkit') { await browser.close(); continue; }
  const page = await (await browser.newContext({ viewport: { width: 390, height: 780 }, locale: 'zh-CN' })).newPage();
  if (name === 'WebGL alone') await page.addInitScript(() => { Object.defineProperty(navigator, 'gpu', { value: undefined }); });
  page.on('pageerror', (e) => wrong.push(String(e)));
  await page.goto(url);
  await page.click('#short');
  await page.waitForFunction(() => document.body.dataset.done, null, { timeout: 90000 });
  const raw = await page.textContent('#raw'), ids = [...raw.matchAll(/^1 [\d.]+ (\S+) /gm)].map((m) => m[1]);
  const all = ['2d-game', '2d-cover', '2d-small', 'webgl-town', 'webgl-boxes', ...(name === 'WebGL alone' ? [] : ['webgpu-town', 'webgpu-boxes']), '2d-play', 'webgl-play'];
  check(`${name}: every scene is measured`, ids.join() === all.join(), raw);
  check(`${name}: and every number is one`, !/NaN|Infinity|undefined/.test(await page.textContent('#end')), raw);
  check(`${name}: nothing is wider than the phone`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: `test/out/speed-${args.length}.png`, fullPage: true });
  await page.reload();
  await page.click('#old button');
  check(`${name}: the last result is kept`, (await page.textContent('#raw')) === raw);
  check(`${name}: no errors`, !wrong.length, wrong.join(' | '));
  await browser.close();
}
server.close();
process.exit(failures ? 1 : 0);
