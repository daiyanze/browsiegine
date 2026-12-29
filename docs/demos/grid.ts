import { Grid, Loop, Rng, fillWindow } from '@syndroo/engine';

const W = 24, H = 13;
const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
const grid = new Grid(W, H);
const goal = { x: 21, z: 6 };

// 0 is open ground, 1 a wall as high as one cell.
grid.fill(7, 0, 1, 9, 1);
grid.fill(14, 4, 1, 9, 1);

const rng = new Rng(3);
const crowd = Array.from({ length: 26 }, () => ({ x: rng.range(1, 5), z: rng.range(1, H - 1) }));

let cell = 1, left = 0, top = 0, brush = 1, last = '';
function size(): void {
  fillWindow(canvas);
  cell = Math.min(canvas.width / W, canvas.height / H);
  left = (canvas.width - W * cell) / 2;
  top = (canvas.height - H * cell) / 2;
}
addEventListener('resize', size);
size();

// Press or drag to build walls, or to take them away again.
function build(e: PointerEvent, first: boolean): void {
  const k = canvas.width / innerWidth;
  const x = Math.floor((e.clientX * k - left) / cell), z = Math.floor((e.clientY * k - top) / cell);
  if (x < 0 || z < 0 || x >= W || z >= H || (x === goal.x && z === goal.z) || (!first && last === `${x} ${z}`)) return;
  last = `${x} ${z}`;
  if (first) brush = grid.at(x, z) ? 0 : 1;
  grid.set(x, z, brush);
}
canvas.addEventListener('pointerdown', (e) => build(e, true));
canvas.addEventListener('pointermove', (e) => { if (e.buttons) build(e, false); });

const loop = new Loop((dt) => {
  loop.steps(dt, () => {
    const way = grid.way(goal.x, goal.z);
    grid.work(400);   // a share of the work in every step, always the same share
    for (const p of crowd) {
      const to = grid.next(way, p.x, p.z);
      if (to) {
        const d = Math.hypot(to[0] - p.x, to[1] - p.z) || 1;
        p.x += ((to[0] - p.x) / d) * 0.06;
        p.z += ((to[1] - p.z) / d) * 0.06;
      }
      grid.push(p, 0.3, 0);
      if (Math.hypot(p.x - goal.x - 0.5, p.z - goal.z - 0.5) < 0.6) { p.x = rng.range(1, 5); p.z = rng.range(1, H - 1); }
    }
  });
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#131a33';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.setTransform(cell, 0, 0, cell, left, top);
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    g.fillStyle = grid.at(x, z) ? '#8fa3d9' : (x + z) % 2 ? '#4c5f9e' : '#465892';
    g.fillRect(x, z, 1.02, 1.02);
  }
  dot(goal.x + 0.5, goal.z + 0.5, 0.5, '#ff7aa8');
  for (const p of crowd) dot(p.x, p.z, 0.3, '#ffd23d');
});
function dot(x: number, z: number, r: number, color: string): void {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, z, r, 0, Math.PI * 2);
  g.fill();
}
loop.start();
