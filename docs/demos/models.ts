import { Loop, Rng } from 'syndroo';
import { type Faces, Shapes, Stage } from 'syndroo/solid';

// Copy these and change them. Each stands on the ground around its own middle, with its front towards -z.
function tree(m: Faces, leaf = '#2f8f4e'): void {
  m.tube([0, 0, 0], [0, 0.6, 0], 0.13, '#7a5230', { sides: 6 });
  for (const [y, r] of [[0.5, 0.75], [1.05, 0.58], [1.6, 0.4]]) m.tube([0, y, 0], [0, y + 0.95, 0], r, leaf, { tip: 0, sides: 7, turn: y });
}
function lamp(m: Faces, light: Faces): void {
  m.tube([0, 0, 0], [0, 0.1, 0], 0.28, '#25305c');
  m.tube([0, 0.1, 0], [0, 2.1, 0], 0.05, '#25305c', { sides: 8 });
  light.block(0, 2.25, 0, 0.34, 0.3, 0.34, '#ffe9a8');
}
function crate(m: Faces): void {
  m.block(0, 0.4, 0, 0.76, 0.76, 0.76, '#c98a4b');
  // Laths along all twelve edges.
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    m.block(a * 0.35, 0.4, b * 0.35, 0.1, 0.8, 0.1, '#94602f');
    m.block(0, 0.4 + a * 0.35, b * 0.35, 0.8, 0.1, 0.1, '#94602f');
    m.block(a * 0.35, 0.4 + b * 0.35, 0, 0.1, 0.1, 0.8, '#94602f');
  }
}
function car(m: Faces, light: Faces, paint = '#ff5a5f'): void {
  const glass = '#25305c';
  m.block(0, 0.5, 0, 1.1, 0.4, 2.3, paint);
  // The cabin is narrower at the top: four slopes and a roof.
  const low = [[-0.52, 0.7, 0.85], [0.52, 0.7, 0.85], [0.52, 0.7, -0.6], [-0.52, 0.7, -0.6]], high = low.map(([x, , z]) => [x * 0.8, 1.12, z * 0.65]);
  low.forEach((a, i) => { const k = (i + 1) % 4; m.slope([a, low[k], high[k], high[i]], glass); });
  m.slope(high, paint);
  for (const x of [-0.5, 0.5]) {
    for (const z of [-0.7, 0.7]) m.tube([x - 0.1, 0.27, z], [x + 0.1, 0.27, z], 0.27, '#1b2138', { sides: 12, start: '#aab4d4', end: '#aab4d4' });
    light.block(x * 0.7, 0.55, -1.16, 0.22, 0.14, 0.04, '#fff3c4');
  }
}

const canvas = document.querySelector('canvas')!;
let stage: Stage;
try { stage = new Stage(canvas, [30, 21], 2048); } catch (e) { document.body.textContent = 'This browser has no WebGL.'; throw e; }
stage.light({ sky: '#dfe7ff', ground: '#6b7bb5', soft: 1.7, sun: '#fff4d6', hard: 2.4, from: [-8, 14, 9], over: [0, 0], reach: 11 });
stage.air('#9db0e4');

// What shines by itself is welded apart from the rest.
const town = new Shapes(stage, null), glow = new Shapes(stage, null, false, { lit: false });
let seed = 3;
function street(): void {
  const rng = new Rng(seed++);
  town.clear(); glow.clear();
  town.block(0, -0.25, 0, 40, 0.5, 40, '#7cc48a');
  town.block(0, 0.01, 0, 40, 0.02, 3.6, '#5b678f');
  for (let x = -19; x < 20; x += 2) town.block(x, 0.03, 0, 0.9, 0.02, 0.1, '#f7f9ff');
  for (let x = -14; x <= 14; x += 2) for (const z of [-3.4, 3.2]) {
    // A group is moved, turned and sized as one.
    const at = { x, z, yaw: rng.range(0, 6), size: rng.range(0.8, 1.3) };
    if (x % 4) town.group({ x, z: z * 0.72 }, () => glow.group({ x, z: z * 0.72 }, () => lamp(town, glow)));
    else if (rng.next() < 0.6) town.group(at, () => tree(town, rng.pick(['#2f8f4e', '#3fa45f', '#e8a33d'])));
    else { town.group(at, () => crate(town)); if (rng.next() < 0.5) town.group({ ...at, y: 0.8 * at.size, size: at.size * 0.7 }, () => crate(town)); }
  }
  for (const [z, yaw] of [[-0.9, -Math.PI / 2], [0.9, Math.PI / 2]]) for (let x = rng.range(-9, -5); x < 10; x += rng.range(3.4, 6)) {
    const at = { x, z, yaw }, paint = rng.pick(['#ff5a5f', '#4f9cff', '#ffd23d', '#f7f9ff']);
    town.group(at, () => glow.group(at, () => car(town, glow, paint)));
  }
  town.weld(); glow.weld();
}
street();
document.querySelector('button')!.onclick = street;

addEventListener('resize', () => stage.resize(innerWidth, innerHeight));
stage.resize(innerWidth, innerHeight);
let time = 0;
new Loop((dt) => {
  time += dt;
  const a = Math.sin(time * 0.25) * 0.6;
  stage.look({ x: Math.sin(a) * 9, y: 4.6, z: Math.cos(a) * 9, yaw: -a, pitch: -0.42, fov: 46 });
  stage.render();
}).start();
