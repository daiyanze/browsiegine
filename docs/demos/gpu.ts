import { Loop } from '@syndroo/engine';
import { Blocks, Shapes, Stage } from '@syndroo/engine/solid';
import { openWebGPU } from '@syndroo/engine/solid/webgpu';

const canvas = document.querySelector('canvas')!, note = document.querySelector('output')!;
const wanted = location.hash.slice(1) || 'webgl';

// A canvas stays with what it was first drawn with, so to change over the page is loaded anew.
for (const b of document.querySelectorAll('button')) {
  b.setAttribute('aria-pressed', String(b.dataset.api === wanted));
  b.onclick = () => { location.hash = b.dataset.api!; location.reload(); };
}

let stage: Stage | null = null;
if (wanted === 'webgpu') stage = await openWebGPU(canvas, [30, 21], 2048).catch(() => null);
const missing = wanted === 'webgpu' && !stage;
stage ??= new Stage(canvas, [30, 21], 2048);
note.textContent = missing ? note.dataset.none! : stage.api === 'webgpu' ? 'WebGPU' : 'WebGL';

// From here on it makes no difference which one it is.
const world = stage;
world.light({ sky: '#dfe7ff', ground: '#4c5f9e', soft: 1.6, sun: '#fff4d6', hard: 2.4, from: [-8, 16, 6], over: [0, 0], reach: 14 });
world.air('#8fa3d9');
const floor = new Shapes(world, null);
floor.box(-14, -0.5, -14, 28, 0.5, 28, '#4c5f9e', '#4c5f9e', null, '#4c5f9e', '#5b70b5');
floor.box(-1, 0, -1, 2, 3, 2, '#ff7aa8', '#ff7aa8', '#ff7aa8', '#ff7aa8', '#ff7aa8');
floor.weld();
const crowd = new Blocks(world, 2000), smoke = new Blocks(world, 40, false, 1, { fading: true, round: true });
addEventListener('resize', () => world.resize(innerWidth, innerHeight));
world.resize(innerWidth, innerHeight);

let time = 0;
new Loop((dt) => {
  time += dt;
  crowd.begin();
  for (let i = 0; i < 2000; i++) {
    const r = 2 + (i % 50) * 0.18, a = i * 2.4 + time / r;
    crowd.put(Math.cos(a) * r, 0.2 + Math.abs(Math.sin(time * 2 + i)) * 0.8, Math.sin(a) * r, 0.14, 0.14, 0.14, i % 3 ? '#ffd23d' : '#ffffff', a);
  }
  crowd.end();
  smoke.begin();
  for (let i = 0; i < 40; i++) { const up = (time * 0.3 + i / 40) % 1; smoke.put(Math.sin(i * 7) * up, 3 + up * 4, Math.cos(i * 5) * up, 0.4 + up, 0.4 + up, 0.4 + up, '#ffffff', 0, (1 - up) * 0.4); }
  smoke.end();
  world.lookDown({ x: 0, z: 0, tall: Math.max(8, 12 * innerHeight / innerWidth) });
  world.render();
}).start();
