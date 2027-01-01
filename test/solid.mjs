// The solid part draws the same with WebGL and with WebGPU, and where there is no WebGPU one can go on with WebGL.
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra === '' ? '' : `  ${extra}`}`); };
const bundle = async (o) => (await build({ bundle: true, format: 'esm', minify: true, write: false, ...o })).outputFiles[0].text;
{
  const plain = await bundle({ stdin: { contents: "import { Stage, Cards, Blocks } from 'syndroo/solid'; console.log(Stage, Cards, Blocks)", resolveDir: '.' } });
  check('a game that stays with WebGL does not carry WebGPU', !/requestAdapter|WebGPURenderer/.test(plain), `${Math.round(plain.length / 1024)} kB`);
}
{
  // The parts of models, by their sums: a closed thing has as much in it as it should only if no face is missing or looks inwards.
  const { Faces } = await import('data:text/javascript;base64,' + Buffer.from(await bundle({ stdin: { contents: "export { Faces } from 'syndroo/solid'", resolveDir: '.' } })).toString('base64'));
  const sums = (build) => {
    const m = new Faces(); build(m);
    const g = m.geometry(), p = g.attributes.position.array, n = g.attributes.normal.array, low = [9, 9, 9], high = [-9, -9, -9];
    let holds = 0, wrong = 0;
    for (let i = 0; i < p.length; i += 9) {
      const [a, b, c] = [0, 3, 6].map((k) => [p[i + k], p[i + k + 1], p[i + k + 2]]), u = b.map((v, k) => v - a[k]), v = c.map((v, k) => v - a[k]);
      const x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...x), dot = (q, w) => q[0] * w[0] + q[1] * w[1] + q[2] * w[2];
      if (l > 1e-6 && dot(x, [n[i], n[i + 1], n[i + 2]]) / l < 0.999) wrong++;
      holds += dot(a, x) / 6;
      for (const q of [a, b, c]) q.forEach((v, k) => { low[k] = Math.min(low[k], v); high[k] = Math.max(high[k], v); });
    }
    return { holds, wrong, size: high.map((v, k) => v - low[k]), mid: high.map((v, k) => (v + low[k]) / 2), faces: p.length / 9 };
  };
  const near = (a, b, by = 1e-4) => [a].flat().every((v, i) => Math.abs(v - [b].flat()[i]) < by), ring = (n, r) => (n / 2) * Math.sin((2 * Math.PI) / n) * r * r;
  const is = (name, build, holds, size, mid) => { const s = sums(build); check(name, !s.wrong && near(s.holds, holds) && (!size || near(s.size, size)) && (!mid || near(s.mid, mid)), JSON.stringify(s)); };
  is('a block is closed and lies around its middle', (m) => m.block(1, 2, 3, 2, 4, 6, '#fff'), 48, [2, 4, 6], [1, 2, 3]);
  check('null leaves a side of it out', sums((m) => m.block(0, 0, 0, 1, 1, 1, '#fff', { bottom: null, top: null })).faces === 8);
  is('a tube that stands', (m) => m.tube([1, 0, 1], [1, 3, 1], 0.5, '#fff', { sides: 12 }), ring(12, 0.5) * 3, [1, 3, 1], [1, 1.5, 1]);
  is('one that lies ahead, one from left to right and one the other way', (m) => { m.tube([0, 0, 0], [0, 0, -3], 0.5, '#fff', { sides: 12 }); m.tube([0, 0, 0], [3, 0, 0], 0.5, '#fff', { sides: 12 }); m.tube([0, 0, 0], [0, -3, 0], 0.5, '#fff', { sides: 12 }); }, ring(12, 0.5) * 9);
  is('one that slants', (m) => m.tube([0, 0, 0], [1, 2, 2], 0.5, '#fff', { sides: 7, turn: 0.3 }), ring(7, 0.5) * 3);
  is('a cone, and one with the point first', (m) => { m.tube([0, 0, 0], [0, 3, 0], 1, '#fff', { tip: 0, sides: 8 }); m.tube([0, 0, 0], [0, 3, 0], 0, '#fff', { tip: 1, sides: 8 }); }, ring(8, 1) * 2);
  for (const sides of [16, 18]) is(`a table top with round ends, of ${sides} sides`, (m) => m.tube([0, 0, 0], [0, 2, 0], 1, '#fff', { long: 1.5, sides }), 2 * (ring(sides, 1) + 3 * 2 * Math.sin(sides === 16 ? Math.PI / 2 : (Math.PI * 80) / 180)), [5, 2, 2 * Math.sin(sides === 16 ? Math.PI / 2 : (Math.PI * 80) / 180)]);
  const wedge = (m) => { const [a, b, c, d, e, f] = [[0, 0, 0], [2, 0, 0], [2, 0, -2], [0, 0, -2], [0, 1, -2], [2, 1, -2]]; m.slope([a, b, f, e], '#fff'); m.slope([a, b, c, d], '#fff', [0, -1, 0]); m.slope([d, c, f, e], '#fff', [0, 0, -1]); m.slope([a, d, e], '#fff', [-1, 0, 0]); m.slope([b, c, f], '#fff', [1, 0, 0]); };
  is('a ramp of slopes, told which way they look or not', wedge, 2, [2, 1, 2]);
  is('a group is turned to the right, sized and moved', (m) => m.group({ x: 5, y: 1, yaw: Math.PI / 2, size: 2 }, () => m.block(0, 0, -1, 1, 1, 2, '#fff')), 16, [4, 2, 2], [7, 1, 0]);
  is('one in another', (m) => m.group({ x: 1, yaw: Math.PI / 2 }, () => m.group({ z: -3, yaw: Math.PI / 2 }, () => m.block(0, 0, -1, 1, 1, 2, '#fff'))), 2, [1, 1, 2], [4, 0, 1]);
  is('a mirror picture is not inside out', (m) => m.group({ size: [-1, 1, 3], pitch: 0.4, roll: 0.2 }, () => wedge(m)), 6);
  is('after a group things are where they were, even if it failed', (m) => { try { m.group({ x: 9 }, () => { throw 0; }); } catch { /* As it should. */ } m.block(0, 0, 0, 1, 1, 1, '#fff'); }, 1, [1, 1, 1], [0, 0, 0]);
  { let at; const m = new Faces(); m.group({ x: 5, yaw: Math.PI / 2 }, () => { at = m.outside(0, 1, -2); }); check('a group says where a place of it is', near(at, [7, 1, 0]), at.join()); }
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
/** How far two pictures are from each other: on the whole, in how many of 100 places by much, and how many colours the first has. */
const differ = (page, a, b) => page.evaluate(async (urls) => {
  const [a, b] = await Promise.all(urls.map(async (u) => { const m = new Image(); m.src = u; await m.decode(); const c = document.createElement('canvas'); c.width = m.width; c.height = m.height; const g = c.getContext('2d'); g.drawImage(m, 0, 0); return g.getImageData(0, 0, m.width, m.height).data; }));
  let sum = 0, far = 0; const seen = new Set();
  for (let i = 0; i < a.length; i += 4) { const k = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); sum += k; if (k > 24) far++; seen.add(a[i] << 16 | a[i + 1] << 8 | a[i + 2]); }
  const n = a.length / 4;
  return { mean: +(sum / n).toFixed(2), far: +(far / n * 100).toFixed(2), colors: seen.size };
}, [a, b]);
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
      const d = await differ(page, gl.shots[i], gpu.shots[i]);
      check(`both draw the same ${name}, ${crisp ? 'crisp' : 'smooth'}`, d.mean < 1.5 && d.far < 1.5 && d.colors > 200, JSON.stringify(d));
    }
  }
  for (const api of ['webgl', 'webgpu']) {
    const [once, single] = [await page.evaluate((a) => window.alike(a, false), api), await page.evaluate((a) => window.alike(a, true), api)];
    for (const [i, name] of ['a few', 'many', 'more, of two kinds', 'moved and hidden', 'changed, gone and glowing', 'from amid them', 'to the right', 'behind', 'away from all', 'most gone', 'all gone'].entries()) {
      const d = await differ(page, once.shots[i], single.shots[i]);
      check(`those alike look the same drawn at once, ${name}, ${api}`, d.mean < 0.1 && d.far < 0.1 && d.colors > (/all/.test(name) ? 0 : 50), JSON.stringify(d));
    }
    check(`and take far fewer calls, ${api}`, once.calls[2] < 10 && single.calls[2] > 80, JSON.stringify([once.calls, single.calls]));
  }
  for (const api of ['webgl', 'webgpu']) {
    const [own, one] = [await page.evaluate((a) => window.few(a, true), api), await page.evaluate((a) => window.few(a, false), api)], d = await differ(page, own.shot, one.shot);
    check(`a game may use one card for all of them, ${api}`, d.mean === 0 && d.colors > 5, JSON.stringify(d));
    check(`and they are drawn once, not twice, ${api}`, own.calls === 1, `${own.calls} calls`);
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
  const { eyes: [ahead, far, right, left, back, low, beside], spot, above } = await page.evaluate(() => window.toward());
  check('one can tell the way to what is out of sight, also behind', ahead.join() === spot.join() && Math.abs(far[0] - 373.2) < 0.1 && right[0] > 1e5 && left[0] < -1e5 && Math.abs(back[0]) > 1e5 && low[1] > 1e5 && beside[0] > 1e5, JSON.stringify([ahead, far, right, left, back, low, beside]));
  check('and from above', Math.abs(above[0][0] - 200) < 1e-6 && Math.abs(above[0][1] - 100) < 1e-6 && above[1][1] > 1000, JSON.stringify(above));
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
