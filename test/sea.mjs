// A wide world: the sea, the sky, and copies of one thing that stand, turn and belong together.
import { build } from 'esbuild';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); };
const page = `
import { Copies, Sea, Stage } from './src/solid';
const canvas = document.querySelector('canvas'), stage = new Stage(canvas);
stage.resize(400, 300);
stage.light({ sky: '#fff', ground: '#fff', soft: 3, sun: '#fff', hard: 0, from: [0, 9, 0], over: [0, 0], reach: 20 });
stage.reach(1, 3000);
const sea = new Sea(stage, { deep: '#0a4a8c', shallow: '#2f9fd0', mirror: '#9cc8f0', high: '#2f7fe0', low: '#cfe8fb', sun: [-0.5, 0.6, 0.4], haze: [400, 2400] });
const red = new Copies(stage, null, 3), r = '#ff0000', b = '#00ff00';
// Red, with a green nose ahead.
red.box(-1, 0, -1, 2, 2, 2, r, r, r, r, r); red.box(-0.4, 0.6, -5, 0.8, 0.8, 4, b, b, b, b, b); red.weld();
const read = () => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const g = c.getContext('2d'); g.drawImage(canvas, 0, 0, 400, 300); return (x, y) => [...g.getImageData(x, y, 1, 1).data].slice(0, 3); };
globalThis.stage = stage; globalThis.sea = sea; globalThis.read = read;
globalThis.shot = (x, z, put) => { stage.look({ x, y: 3, z, yaw: 0, pitch: 0, fov: 60 }); stage.follow(x, z); sea.flow(0.03); red.begin(); put?.(red); red.end(); stage.render(); const at = read(); return { at, spot: (...p) => stage.spot(...p) }; };
`;
const bundle = await build({ stdin: { contents: page, resolveDir: '.', loader: 'ts' }, bundle: true, format: 'iife', write: false });
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const tab = await browser.newPage({ viewport: { width: 400, height: 300 } });
const wrong = [];
tab.on('pageerror', (e) => wrong.push(e.message));
tab.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
await tab.setContent('<canvas style="width:400px;height:300px"></canvas>');
await tab.addScriptTag({ content: bundle.outputFiles[0].text });

const blue = ([r, , b]) => b > r + 30;
for (const [x, z] of [[0, 0], [900, -700]]) {
  const [up, down] = await tab.evaluate(([x, z]) => { const { at } = shot(x, z); return [at(200, 20), at(200, 280)]; }, [x, z]);
  check(`sky above and water below at ${x}, ${z}`, blue(up) && blue(down) && up[1] > down[1], `${up} / ${down}`);
}
const put = await tab.evaluate(() => {
  const isRed = (p) => p[0] > 150 && p[1] < 90, isGreen = (p) => p[1] > 150 && p[0] < 90, see = (s, x, y, z) => { const [a, b] = s.spot(x, y, z); return s.at(Math.round(a), Math.round(b)); };
  const a = shot(0, 0, (m) => { m.put(0, 0, -20); m.put(8, 0, -20, Math.PI / 2); m.put(-8, 0, -20, 0, 0, 0, 1, '#000'); });
  const own = shot(0, 0, (m) => { m.frame(0, 0, -20, Math.PI / 2); m.put(0, 0, -6); });
  const none = shot(0, 0, () => {});
  const many = shot(0, 0, (m) => { for (let i = 0; i < 9; i++) m.put(i * 4 - 8, 0, -20); });
  return { stands: isRed(see(a, 0, 1, -19)), turns: isGreen(see(a, 11, 1, -19.6)), tint: Math.max(...see(a, -8, 1, -19)) < 60, frame: isRed(see(own, 6, 1, -19)), gone: !isRed(see(none, 0, 1, -19)), full: isRed(see(many, 0, 1, -19)) && !isRed(see(many, 8, 1, -19)) };
});
check('copies stand where they are put', put.stands);
check('a quarter turn points right', put.turns);
check('a tint darkens one of them', put.tint);
check('in a frame places turn along', put.frame);
check('nothing is left from the last picture', put.gone);
check('more than there is room for are left out', put.full);
// From high above, towards the sun and moving fast: how many spots of water suddenly light up or go dark.
const [rough, calm] = await tab.evaluate(() => [0, 1].map((much) => {
  sea.calm(much); let sum = 0, last = null;
  for (let i = 0; i < 6; i++) {
    stage.look({ x: i * 1.3, y: 40, z: 0, yaw: -2.24, pitch: -0.75, fov: 50 }); sea.flow(1 / 30); stage.render(); const at = globalThis.read(), now = [];
    for (let x = -42; x <= -22; x += 1) for (let z = 16; z <= 38; z += 1) { const [a, b] = stage.spot(x, 0, z); now.push(at(Math.round(a), Math.round(b))[1]); }
    if (last) now.forEach((v, n) => { sum += +(Math.abs(v - last[n]) > 24); }); last = now;
  }
  return sum;
}));
await tab.evaluate(() => sea.calm(0));
check('calm water does not glitter', rough > 20 && calm < rough / 10, `${calm} / ${rough}`);
const eased = await tab.evaluate(() => { const gl = document.querySelector('canvas').getContext('webgl2'), mid = () => { const p = new Uint8Array(4); gl.readPixels(gl.drawingBufferWidth >> 1, 9, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); return [...p]; }; shot(0, 0); let n = 0; while (!stage.ease(40) && ++n < 400); return { n, wide: gl.drawingBufferWidth, now: mid() }; });
// 40 ms at first, and as quick as can be once it is less sharp. Where that does not help it gives up.
const back = await tab.evaluate(() => { const gl = document.querySelector('canvas').getContext('webgl2'), run = (ms, most) => { for (let i = 0; i < most; i++) if (stage.ease(ms)) return gl.drawingBufferWidth; return 0; }; const up = [run(16, 2000)]; stage.sharp = 0.8; const down = []; for (let i = 0; i < 600; i++) if (stage.ease(34)) down.push(+stage.sharp.toFixed(2)); return { up, down, now: stage.sharp }; });
check('and sharp again when it can be', back.up[0] === 400, JSON.stringify(back));
check('where fewer pixels do not help it goes back to what the game has set, and not above', back.down.at(-1) === 0.8 && back.now === 0.8 && Math.min(...back.down) === 0.5, JSON.stringify(back));
check('less sharp, the picture is still there at once', eased.wide < 400 && eased.now[2] > 60 && eased.now[3] === 255, JSON.stringify(eased));
check('no errors', !wrong.length, wrong.join(' '));
await browser.close();
process.exit(failures ? 1 : 0);
