import { Controls, Loop, Rng, fillWindow, firstHit, moveRound, touches } from 'syndroo';
import type { Box } from 'syndroo';

const W = 640, H = 360;
const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
addEventListener('resize', () => fillWindow(canvas));
fillWindow(canvas);

const walls: Required<Pick<Box, 'x' | 'y' | 'w' | 'h'>>[] = [
  { x: -20, y: -20, w: W + 40, h: 30 }, { x: -20, y: H - 10, w: W + 40, h: 30 },
  { x: -20, y: 0, w: 30, h: H }, { x: W - 10, y: 0, w: 30, h: H },
  { x: 150, y: 80, w: 14, h: 200 }, { x: 300, y: 10, w: 14, h: 130 }, { x: 300, y: 220, w: 14, h: 130 }, { x: 420, y: 170, w: 120, h: 14 },
];
const posts = [{ x: 230, y: 180, r: 22 }, { x: 480, y: 80, r: 26 }, { x: 480, y: 270, r: 26 }];
const solid = [...walls, ...posts];

const rng = new Rng(4);
const me = { x: 70, y: 180, r: 12 };
const foes = Array.from({ length: 6 }, () => ({ x: 0, y: 0, r: 11 }));
const shots: { x: number; y: number; vx: number; vy: number; bounces: number }[] = [];
function place(f: typeof me): void {
  do { f.x = rng.range(30, W - 30); f.y = rng.range(30, H - 30); } while (solid.some((s) => touches(f, s)));
}
foes.forEach(place);

const controls = new Controls({}, { on: () => true });
let to: { x: number; y: number } | null = null, wait = 0;
const scale = () => Math.min(canvas.width / W, canvas.height / H);
const point = (e: PointerEvent) => {
  const k = canvas.width / innerWidth, s = scale();
  to = { x: (e.clientX * k - (canvas.width - W * s) / 2) / s, y: (e.clientY * k - (canvas.height - H * s) / 2) / s };
};
canvas.addEventListener('pointerdown', point);
canvas.addEventListener('pointermove', (e) => { if (e.buttons) point(e); });

const loop = new Loop((dt) => {
  controls.read();
  loop.steps(dt, () => {
    let { x, y } = controls.move;
    if (x || y) to = null;
    else if (to) { const d = Math.hypot(to.x - me.x, to.y - me.y); if (d < 4) to = null; else { x = (to.x - me.x) / d; y = (to.y - me.y) / d; } }
    moveRound(me, me.r, x * 3, y * 3, solid);

    // Shoots at the nearest one with nothing in between.
    const near = foes.filter((f) => !firstHit(me.x, me.y, f.x, f.y, 3, solid)).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
    if (near && --wait <= 0) {
      const d = Math.hypot(near.x - me.x, near.y - me.y), a = rng.range(-0.2, 0.2), c = Math.cos(a), s = Math.sin(a);
      const ux = (near.x - me.x) / d, uy = (near.y - me.y) / d;
      shots.push({ x: me.x, y: me.y, vx: (ux * c - uy * s) * 14, vy: (ux * s + uy * c) * 14, bounces: 2 });
      wait = 20;
    }
    for (const s of [...shots]) {
      const hit = firstHit(s.x, s.y, s.x + s.vx, s.y + s.vy, 3, [...solid, ...foes]);
      if (!hit) { s.x += s.vx; s.y += s.vy; continue; }
      const foe = foes.find((f) => f === hit.what);
      if (foe) place(foe);
      if (foe || !s.bounces--) { shots.splice(shots.indexOf(s), 1); continue; }
      // Off the wall, the way it faces.
      const into = s.vx * hit.nx + s.vy * hit.ny;
      s.x = hit.x; s.y = hit.y;
      s.vx -= 2 * into * hit.nx; s.vy -= 2 * into * hit.ny;
    }
    controls.flush();
  });

  const s = scale();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#131a33';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.setTransform(s, 0, 0, s, (canvas.width - W * s) / 2, (canvas.height - H * s) / 2);
  g.fillStyle = '#4c5f9e';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#8fa3d9';
  for (const w of walls) g.fillRect(w.x, w.y, w.w, w.h);
  for (const p of posts) dot(p.x, p.y, p.r, '#8fa3d9');
  for (const f of foes) dot(f.x, f.y, f.r, '#ff7aa8');
  for (const q of shots) dot(q.x, q.y, 3, '#fff');
  dot(me.x, me.y, me.r, '#ffd23d');
});
function dot(x: number, y: number, r: number, color: string): void {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}
loop.start();
