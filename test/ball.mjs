// The ball and the raised view of the engine, without a browser: node test/ball.mjs
import { build } from 'esbuild';

const { outputFiles } = await build({ entryPoints: ['src/index.ts'], bundle: true, format: 'esm', write: false });
const E = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
let bad = 0;
const check = (name, ok, more = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more ? ` (${more})` : ''}`); };
const K = { r: 0.4, gravity: 16, bounce: 0.6, grip: 0.85, roll: 5, air: 0.006, curl: 1, calm: 0.4 };
const dt = 1 / 60;
const run = (b, solids, n, each = () => {}) => { const hits = []; for (let i = 0; i < n; i++) { hits.push(...E.stepBall(b, K, solids, dt)); each(b); } return hits; };

// ---- flying, bouncing, rolling
let b = { ...E.newBall(0, 0, 5) };
let tops = [], up = false;
run(b, [], 600, (q) => { if (up && q.vz <= 0) tops.push(q.z); up = q.vz > 0; });
check('every bounce is lower than the one before', tops.length > 2 && tops.every((t, i) => !i || t < tops[i - 1]), tops.slice(0, 3).map((t) => t.toFixed(2)).join(' > '));
check('it comes to rest on the ground', b.z === K.r && E.speedOf(b) === 0);
for (const spin of [0, 0.8]) {
  const v = E.toss({ x: 0, y: 0, z: 0.4 }, { x: 30, y: -12, z: 2 }, 1.2, K, spin);
  b = { ...E.newBall(0, 0, 0.4), ...v, spin };
  run(b, [], 72);
  check(`a toss arrives where and when it should${spin ? ', bent' : ''}`, Math.hypot(b.x - 30, b.y + 12, b.z - 2) < 0.6, `${Math.hypot(b.x - 30, b.y + 12, b.z - 2).toFixed(2)} off`);
}
const v0 = E.rollFor(20, 8, K);
b = { ...E.newBall(0, 0, 0.4), vx: v0 };
const t0 = E.rollTime(20, v0, K);
run(b, [], Math.round(t0 * 60));
check('a rolling ball arrives with the speed asked for', Math.abs(b.x - 20) < 0.6 && Math.abs(b.vx - 8) < 0.6, `${b.x.toFixed(1)}, ${b.vx.toFixed(1)}`);
b = { ...E.newBall(3, 4, 1), vx: 9, held: 2 };
run(b, [], 30);
check('a held ball stays where it is', b.x === 3 && b.z === 1);

// ---- solids
const post = { id: 'post', kind: 'bar', ax: 10, ay: 0, az: 0, bx: 10, by: 0, bz: 5, r: 0.15, bounce: 0.6 };
b = { ...E.newBall(0, 0.1, 1), vx: 60 };
let hits = run(b, [post], 20);
check('a fast ball does not pass through a post', hits.some((h) => h.id === 'post') && b.vx < 0);
b = { ...E.newBall(0, 0, 1), vx: 40 };
hits = run(b, [{ id: 'net', kind: 'box', x0: 10, y0: -5, z0: 0, x1: 10.2, y1: 5, z1: 5, bounce: 0.05 }], 40);
check('a net stops it', hits.some((h) => h.id === 'net') && b.x < 10 && Math.abs(b.vx) < 6);
const ring = { id: 'ring', kind: 'ring', x: 0, y: 0, z: 3, r: 0.75, tube: 0.05, bounce: 0.5 };
b = E.newBall(0, 0, 6);
hits = run(b, [ring], 40);
check('it falls through the middle of a ring', !hits.some((h) => h.id === 'ring') && b.z < 3);
b = E.newBall(0.75, 0, 6);
hits = run(b, [ring], 60);
check('and bounces off its rim', hits.some((h) => h.id === 'ring'));
const a = { ...E.newBall(1, 2, 3), vx: 12, vy: -7, vz: 9, spin: 0.5 };
check('looking ahead is what then happens', JSON.stringify(E.foresee(a, K, [post], dt, 3, 20).at(-1)) === (() => { const c = { ...a }; run(c, [post], 60); return JSON.stringify(c); })());

// ---- the view
const g = new E.GroundView();
g.size(1280, 720);
g.look({ x: 40, y: 95, z: 26, tilt: 0.42, fov: 0.55 });
let worst = 0;
for (const [x, y, z] of [[40, 30, 0], [10, 60, 0], [70, 5, 2]]) { const p = g.at(x, y, z); const q = g.back(p.x, p.y, z); worst = Math.max(worst, Math.hypot(q.x - x, q.y - y)); }
check('a point of the screen leads back to its point on the field', worst < 1e-6);
check('near is bigger and lower than far', g.at(40, 60).k > g.at(40, 5).k && g.at(40, 60).y > g.at(40, 5).y);
check('there is no field in the sky', g.back(640, -4000) === null);
if (bad) process.exit(1);
