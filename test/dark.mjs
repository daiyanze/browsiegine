// Light and sight: what `sight` says against walking along rays in tiny steps, then the pixels in a real browser.
import { build } from 'esbuild';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };
const res = await build({ stdin: { contents: "export { Dark, sight } from './src/dark'; export { Grid } from './src/grid'; export { Rng } from './src/rng';", resolveDir: '.', loader: 'ts' }, bundle: true, format: 'esm', write: false });
const code = res.outputFiles[0].text;
const { sight, Grid, Rng } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

/** Whether a point lies in a shape. */
const within = (s, x, y) => {
  let odd = false;
  for (let i = 0, j = s.length - 2; i < s.length; j = i, i += 2) if (s[i + 1] > y !== s[j + 1] > y && x < ((s[j] - s[i]) * (y - s[i + 1])) / (s[j + 1] - s[i + 1]) + s[i]) odd = !odd;
  return odd;
};
/** Compares a shape with small steps towards random points. Whatever passes a corner by less than `slack` may be either. */
function compare(rng, x, y, r, shape, solid, slack) {
  let wrong = 0, open = 0, shut = 0;
  for (let n = 0; n < 300; n++) {
    const a = rng.range(0, Math.PI * 2), d = rng.range(0, r * 0.99), px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
    let sure = false, near = false;
    for (let t = 0; t <= d; t += slack / 2) {
      const v = solid(x + Math.cos(a) * t, y + Math.sin(a) * t);
      if (v < -slack) sure = true; else if (v < slack) near = true;
    }
    if (!sure && near) continue;
    if (sure) shut++; else open++;
    if (within(shape, px, py) === sure) wrong++;
  }
  return { wrong, open, shut };
}
{
  const rng = new Rng(5), sum = { wrong: 0, open: 0, shut: 0 };
  const box = (b, x, y) => { const dx = Math.max(b.x - x, x - b.x - b.w), dy = Math.max(b.y - y, y - b.y - b.h); return Math.max(dx, dy) > 0 ? Math.hypot(Math.max(0, dx), Math.max(0, dy)) : Math.max(dx, dy); };
  const how = (b, x, y) => ('r' in b ? Math.hypot(x - b.x, y - b.y) - b.r : box(b, x, y));
  for (let n = 0; n < 60; n++) {
    const walls = Array.from({ length: 8 }, (_, i) => (i < 6 ? { x: rng.range(0, 90), y: rng.range(0, 90), w: rng.range(2, 30), h: rng.range(2, 30) } : { x: rng.range(0, 100), y: rng.range(0, 100), r: rng.range(3, 10) }));
    // Every second time on a whole number, in line with the sides of some.
    if (n % 2) for (const w of walls) for (const k in w) w[k] = Math.round(w[k]);
    const x = n % 2 ? 50 : rng.range(10, 90), y = n % 2 ? 50 : rng.range(10, 90), counted = walls.filter((w) => how(w, x, y) > 0);
    const got = compare(rng, x, y, 60, sight(x, y, 60, walls), (px, py) => Math.min(...counted.map((w) => how(w, px, py)), 99), 0.2);
    for (const k in sum) sum[k] += got[k];
  }
  check('past boxes and posts one sees what a straight line reaches', !sum.wrong && sum.open > 3000 && sum.shut > 3000, JSON.stringify(sum));
}
{
  const rng = new Rng(8), sum = { wrong: 0, open: 0, shut: 0 };
  for (let n = 0; n < 40; n++) {
    const g = new Grid(24, 24);
    for (let i = 0; i < 60; i++) g.set(Math.floor(rng.range(0, 24)), Math.floor(rng.range(0, 24)), i % 3 ? 3 : 1);
    const x = n % 2 ? 12.5 : rng.range(1, 23), y = n % 2 ? 12.5 : rng.range(1, 23), own = [Math.floor(x), Math.floor(y)];
    const walls = [];
    for (let j = -1; j <= 24; j++) for (let i = -1; i <= 24; i++) if (g.at(i, j) > 1 && (i !== own[0] || j !== own[1])) walls.push([i, j]);
    const solid = (px, py) => { let least = 9; for (const [i, j] of walls) { const v = Math.max(i - px, px - i - 1, j - py, py - j - 1); if (v < least) least = v; } return least; };
    const got = compare(rng, x, y, 9, sight(x, y, 9, g, 0, 1), solid, 0.03);
    for (const k in sum) sum[k] += got[k];
  }
  check('the same over a Grid, where low cells hide nothing', !sum.wrong && sum.open > 1500 && sum.shut > 1500, JSON.stringify(sum));
}
{
  const wall = [{ x: 10, y: -50, w: 5, h: 100 }];
  check('light goes a little way into a wall if asked', !within(sight(0, 0, 40, wall), 11, 0) && within(sight(0, 0, 40, wall, 2), 11, 0) && !within(sight(0, 0, 40, wall, 2), 13, 0));
  check('ledges, what is gone and what one stands in hide nothing', within(sight(0, 0, 40, [{ x: 10, y: -50, w: 5 }, { ...wall[0], gone: true }, { x: -5, y: -5, w: 10, h: 10 }, { x: 1, y: 1, r: 4 }]), 30, 0));
  const row = Array.from({ length: 10 }, (_, i) => ({ x: 10, y: -50 + i * 10, w: 5, h: 10 }));
  check('no light comes through where two walls touch', Array.from({ length: 41 }, (_, i) => i - 20).every((y) => !within(sight(0, 0, 40, row), 16, y)));
  const s = sight(3, 4, 10, (dx) => (dx > 0 ? 5 : 99));
  check('any other ground works through a function', within(s, 7.5, 4) && !within(s, 8.5, 4) && within(s, -6, 4) && !within(s, -7.5, 4));
  const g = new Grid(60, 60), t = performance.now();
  for (let i = 0; i < 700; i++) g.set((i * 37) % 60, (i * 53) % 59, 2);
  for (let i = 0; i < 50; i++) sight(30.5, 30.5, 26, g);
  const ms = (performance.now() - t) / 50;
  check('a crowded map takes little time', ms < 8, `${ms.toFixed(1)} ms`);
  console.log(`      ${ms.toFixed(2)} ms for each look around over 700 walls`);
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 300, height: 200 } });
  await page.setContent('<canvas width="300" height="200"></canvas>');
  await page.addScriptTag({ type: 'module', content: `${code.replace(/export\s*\{[^}]*\};?\s*$/, '')}\nwindow.syn = { Dark, sight };` });
  const seen = await page.evaluate(() => {
    const { Dark, sight } = window.syn, g = document.querySelector('canvas').getContext('2d'), dark = new Dark('#000', 300);
    const at = (x, y) => g.getImageData(x, y, 1, 1).data[0];
    // The world is shown at twice its size, from (50, 20) on.
    const picture = (deep, light) => { g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, 0, 300, 200); g.setTransform(2, 0, 0, 2, -100, -40); dark.begin(50, 20, 150, 100, deep); light(); dark.draw(g); };
    const out = {};
    g.imageSmoothingEnabled = false;
    picture(0.6, () => {}); out.night = at(150, 100);
    picture(1, () => dark.light(125, 70, 30)); out.round = [at(150, 100), at(180, 100), at(205, 100), at(215, 100)];
    picture(1, () => dark.light(125, 70, 30, 0.5)); out.half = at(150, 100);
    picture(1, () => { dark.light(125, 70, 30, 0.5); dark.light(125, 70, 30, 0.5); }); out.both = at(150, 100);
    picture(1, () => dark.light(125, 70, 30, 1, { core: 0.8 })); out.core = at(195, 100);
    const wall = [{ x: 135, y: 60, w: 4, h: 20 }];
    picture(1, () => dark.light(125, 70, 40, 1, { shape: sight(125, 70, 40, wall) })); out.behind = [at(165, 100), at(185, 100), at(150, 140)];
    picture(1, () => dark.show(sight(125, 70, 40, wall))); out.show = [at(165, 100), at(185, 100), at(80, 100)];
    picture(0, () => dark.light(125, 70, 30)); out.day = at(20, 20);
    out.sheet = dark.canvas.getContext('2d').getImageData(5, 5, 1, 1).data[3];
    picture(1, () => { dark.light(125, 70, 0); dark.light(125, 70, -5); dark.light(900, 900, 20); dark.show([]); }); out.none = at(150, 100);
    dark.begin(0, 0, 0, 0); dark.light(1, 1, 5); dark.draw(g);
    out.size = [dark.canvas.width, dark.canvas.height]; out.smooth = g.imageSmoothingEnabled;
    return out;
  });
  const about = (v, to, by = 6) => Math.abs(v - to) <= by, { round } = seen;
  check('without light it is as dark as it was told', about(seen.night, 102) && seen.none === 0, JSON.stringify(seen));
  check('a light fades from its middle to its edge', round[0] > 245 && about(round[1], 178, 10) && round[2] > 0 && round[2] < 60 && round[3] === 0, round.join());
  check('its strength counts, and two lights are brighter than one', about(seen.half, 128) && about(seen.both, 191), `${seen.half} ${seen.both}`);
  check('the core does not fade', seen.core > 245, String(seen.core));
  check('walls stop a light, and only behind them it is dark', seen.behind[0] > 200 && seen.behind[1] === 0 && seen.behind[2] > 80, seen.behind.join());
  check('what somebody sees is lit evenly', seen.show[0] > 250 && seen.show[1] === 0 && seen.show[2] > 250, seen.show.join());
  check('by day nothing is drawn and the sheet is empty', seen.day === 255 && seen.sheet === 0, `${seen.day} ${seen.sheet}`);
  check('the sheet has the size it was told, and the canvas its settings back', seen.size.join() === '300,200' && !seen.smooth, `${seen.size} ${seen.smooth}`);
} finally { await browser.close(); }
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
