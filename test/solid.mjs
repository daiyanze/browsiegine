// The solid part draws the same with WebGL and with WebGPU, and where there is no WebGPU one can go on with WebGL.
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra === '' ? '' : `  ${extra}`}`); };
const bundle = async (o) => (await build({ bundle: true, format: 'esm', minify: true, write: false, ...o })).outputFiles[0].text;
{
  const plain = await bundle({ stdin: { contents: "import { Stage, Cards, Blocks } from '@syndroo/engine/solid'; console.log(Stage, Cards, Blocks)", resolveDir: '.' } });
  check('a game that stays with WebGL does not carry WebGPU', !/requestAdapter|WebGPURenderer/.test(plain), `${Math.round(plain.length / 1024)} kB`);
}
const script = await bundle({ entryPoints: ['test/solid-scene.ts'] });
const server = createServer((q, a) => { a.writeHead(200, { 'content-type': q.url === '/s.js' ? 'text/javascript' : 'text/html' }); a.end(q.url === '/s.js' ? script : '<!doctype html><body><script type="module" src="s.js"></script>'); }).listen(0);
const url = `http://localhost:${server.address().port}`;
const open = async (args) => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', ...args] }), page = await browser.newPage(), wrong = [];
  page.on('pageerror', (e) => wrong.push(String(e)));
  page.on('console', (m) => { if (/error|warning/.test(m.type()) && !/GPU stall|software WebGL/i.test(m.text())) wrong.push(m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.shoot);
  return { browser, page, wrong };
};
mkdirSync('test/out', { recursive: true });
{
  // The software card needs all four to show a canvas.
  const { browser, page, wrong } = await open(['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader']);
  for (const crisp of [true, false]) {
    const [gl, gpu] = [await page.evaluate((c) => window.shoot('webgl', c), crisp), await page.evaluate((c) => window.shoot('webgpu', c), crisp)];
    check('each says what it draws with', gl.api === 'webgl' && gpu.api === 'webgpu');
    check('places on the screen are the same', JSON.stringify(gl.at.flat().map((n) => n.toFixed(3))) === JSON.stringify(gpu.at.flat().map((n) => n.toFixed(3))), JSON.stringify([gl.at, gpu.at]));
    check('and so is what a picture costs', JSON.stringify(gl.cost) === JSON.stringify(gpu.cost), JSON.stringify([gl.cost, gpu.cost]));
    for (const [i, name] of ['from above', 'through eyes', 'after a change'].entries()) {
      for (const [api, s] of [['webgl', gl], ['webgpu', gpu]]) writeFileSync(`test/out/solid-${crisp ? 'crisp' : 'smooth'}-${i}-${api}.png`, Buffer.from(s.shots[i].split(',')[1], 'base64'));
      // Rims are smoothed a little differently, so a few pixels may be off, but not many and not by much on the whole.
      const d = await page.evaluate(async (urls) => {
        const [a, b] = await Promise.all(urls.map(async (u) => { const m = new Image(); m.src = u; await m.decode(); const c = document.createElement('canvas'); c.width = m.width; c.height = m.height; const g = c.getContext('2d'); g.drawImage(m, 0, 0); return g.getImageData(0, 0, m.width, m.height).data; }));
        let sum = 0, far = 0; const seen = new Set();
        for (let i = 0; i < a.length; i += 4) { const k = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); sum += k; if (k > 24) far++; seen.add(a[i] << 16 | a[i + 1] << 8 | a[i + 2]); }
        const n = a.length / 4;
        return { mean: +(sum / n).toFixed(2), far: +(far / n * 100).toFixed(2), colors: seen.size };
      }, [gl.shots[i], gpu.shots[i]]);
      check(`both draw the same ${name}, ${crisp ? 'crisp' : 'smooth'}`, d.mean < 1.5 && d.far < 1.5 && d.colors > 200, JSON.stringify(d));
    }
  }
  check('and nothing is complained about', !wrong.length, wrong.slice(0, 5).join(' | '));
  await browser.close();
}
{
  const { browser, page } = await open(['--disable-features=WebGPU', '--disable-blink-features=WebGPU']);
  await page.evaluate(() => Object.defineProperty(navigator, 'gpu', { value: undefined, configurable: true }));
  const none = await page.evaluate(() => window.without());
  await page.evaluate(() => Object.defineProperty(navigator, 'gpu', { value: { requestAdapter: async () => null } }));
  const refused = await page.evaluate(() => window.without());
  check('without WebGPU one is told, and the same canvas still takes WebGL', [none, refused].every(([said, api]) => /no WebGPU/.test(said) && api === 'webgl'), JSON.stringify([none, refused]));
  await browser.close();
}
{
  const { browser, page } = await open([]);
  const cold = await page.evaluate(() => window.order(false)); await page.reload(); await page.waitForFunction(() => window.shoot);
  const warm = await page.evaluate(() => window.order(true));
  // Once the canvas is begun nothing may come in between, or a large screen takes twice as long.
  check('pictures and shadows are done before the canvas is begun', JSON.stringify(warm.told) === JSON.stringify(['picture', 'clear shadow', 'draw shadow', 'clear', 'draw']), JSON.stringify(warm.told));
  check('after warm() nothing is left to prepare when hidden things show', cold.late > 0 && warm.late === 0, `${cold.late} without, ${warm.late} with it`);
  await browser.close();
}
server.close();
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
