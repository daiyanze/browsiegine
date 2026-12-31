import { Controls, Loop, fillWindow, letGo, moveBody, newBody, stepPlatforms, topAt } from 'syndroo';
import type { Platform } from 'syndroo';

const W = 640, H = 360;
const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
addEventListener('resize', () => fillWindow(canvas));
fillWindow(canvas);

const all: Platform[] = [
  { x: 0, y: 310, w: 250, h: 60 },
  { x: 250, y: 310, w: 80, y2: 260, h: 110 },                            // a slope
  { x: 330, y: 260, w: 60, h: 110 },
  { x: 390, y: 260, w: 50, path: { dx: 100, dy: 0, secs: 4 } },          // travels
  { x: 540, y: 260, w: 100, h: 110 },
  { x: 590, y: 220, w: 50, h: 40 },
  { x: 480, y: 170, w: 70, sink: { by: 40, speed: 60, back: 30 } },      // sinks under a weight
  { x: 330, y: 130, w: 100 },                                            // ledges, to jump up through
  { x: 180, y: 190, w: 90 },
  { x: 180, y: 120, w: 90 },
  { x: 60, y: 300, w: 60, h: 12, path: { dx: 0, dy: -180, secs: 6 } },   // a lift
];
const HOW = { gravity: 1500, fall: 800, step: 6 };
const me = newBody(30, 310, 20, 28);
const controls = new Controls({ jump: { keys: ['Space', 'KeyW', 'ArrowUp'], pad: ['south'] } }, { on: () => true });

// On a touch screen: hold a side to walk there, high up to jump as well.
let hold: { x: number; high: boolean } | null = null;
canvas.addEventListener('pointerdown', (e) => { hold = { x: e.clientX < innerWidth / 2 ? -1 : 1, high: e.clientY < innerHeight / 2 }; });
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { hold = null; });

let tick = 0, squash = 0, asked = 1;
const loop = new Loop((dt) => {
  controls.read();
  loop.steps(dt, () => {
    const walk = controls.move.x || (hold?.x ?? 0);
    me.vx += (walk * 200 - me.vx) * 0.2;
    asked = controls.hit('jump') || hold?.high ? 0 : asked + 1 / 60;
    // A jump counts a little before the landing and a little after the edge.
    if (asked < 0.1 && me.air < 0.1) { me.vy = -560; asked = 1; }
    if (controls.move.y > 0.6) letGo(all, me);

    stepPlatforms(all, ++tick / 60, 1 / 60);
    const bump = moveBody(all, me, 1 / 60, HOW);
    squash = bump.landed ? Math.min(0.4, bump.landed / 1500) : squash * 0.85;
    if (bump.crushed || me.y > H + 80) Object.assign(me, newBody(30, 200, me.w, me.h));
    controls.flush();
  });

  const s = Math.min(canvas.width / W, canvas.height / H);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#4c5f9e';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.setTransform(s, 0, 0, s, (canvas.width - W * s) / 2, canvas.height - H * s);
  for (const p of all) {
    const low = p.h === undefined ? 6 : p.h;
    g.fillStyle = p.path || p.sink ? '#ff7aa8' : p.h === undefined ? '#8fa3d9' : '#131a33';
    g.beginPath();
    g.moveTo(p.x, p.y);
    g.lineTo(p.x + p.w, topAt(p, p.x + p.w));
    g.lineTo(p.x + p.w, p.y + low);
    g.lineTo(p.x, p.y + low);
    g.fill();
  }
  g.fillStyle = '#ffd23d';
  const w = me.w * (1 + squash), h = me.h * (1 - squash);
  g.fillRect(me.x - w / 2, me.y - h, w, h);
});
loop.start();
