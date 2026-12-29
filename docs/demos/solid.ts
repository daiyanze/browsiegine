import { Loop, Rng } from '@syndroo/engine';
import { Blocks, Shapes, Stage } from '@syndroo/engine/solid';

const canvas = document.querySelector('canvas')!;
const button = document.querySelector('button')!;
button.setAttribute('aria-label', 'Change the view');

let stage: Stage;
try { stage = new Stage(canvas, [30, 21], 2048); } catch (e) { document.body.textContent = 'This browser has no WebGL.'; throw e; }

// x to the right, z towards the camera, y up.
stage.light({ sky: '#dfe7ff', ground: '#4c5f9e', soft: 1.6, sun: '#fff4d6', hard: 2.4, from: [-8, 16, 6], over: [0, 0], reach: 14 });
stage.air('#8fa3d9');

// What stands still is welded into one piece. Only this throws shadows.
const town = new Shapes(stage, null), rng = new Rng(11);
town.box(-14, -0.5, -14, 28, 0.5, 28, '#4c5f9e', '#4c5f9e', null, '#4c5f9e', '#5b70b5');
for (let x = -9; x <= 9; x += 3) for (let z = -9; z <= 9; z += 3) {
  if (!x || Math.hypot(x, z) < 5) continue;   // a street through the middle
  const h = rng.range(0.8, 3.6), c = rng.pick(['#f7f9ff', '#ff7aa8', '#25305c']);
  town.box(x - 0.8, 0, z - 0.8, 1.6, h, 1.6, c, c, c, c, c);
}
town.weld();

// What moves is put anew for every picture.
const crowd = new Blocks(stage, 200);
let time = 0, eye = false;
button.onclick = () => {
  eye = !eye;
  // The raised camera is far away, and haze would cover all it sees.
  stage.air('#8fa3d9', eye ? ['#8fa3d9', 8, 34] : undefined);
};
addEventListener('resize', () => stage.resize(innerWidth, innerHeight));
stage.resize(innerWidth, innerHeight);

new Loop((dt) => {
  time += dt;
  stage.ease(dt * 1000);
  crowd.begin();
  for (let i = 0; i < 120; i++) {
    const a = time * 0.5 + (i / 120) * Math.PI * 2, r = 2.6 + Math.sin(i * 1.7) * 1.2;
    crowd.put(Math.cos(a) * r, 0.5 + Math.abs(Math.sin(time * 2 + i)) * 1.4, Math.sin(a) * r, 0.24, 0.24, 0.24, i % 3 ? '#ffd23d' : '#ffffff', a);
  }
  crowd.end();
  if (eye) stage.look({ x: Math.sin(time * 0.3) * 1.5, y: 1.6, z: 8, yaw: Math.sin(time * 0.3) * -0.3, pitch: -0.05, fov: 70 });
  else stage.lookDown({ x: 0, z: 0, tall: Math.max(8, 12 * innerHeight / innerWidth) });
  stage.render();
}).start();
