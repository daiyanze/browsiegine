import { Dark, Keys, Loop, clamp, fillWindow, sight } from 'syndroo';

const W = 640, H = 360;
const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
const keys = new Keys({ ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down' }, () => true);

const walls = [
  { x: 150, y: 60, w: 24, h: 130 }, { x: 150, y: 60, w: 120, h: 24 }, { x: 360, y: 190, w: 24, h: 120 },
  { x: 384, y: 190, w: 110, h: 24 }, { x: 250, y: 250, r: 20 }, { x: 440, y: 90, r: 26 },
];
const fires = [{ x: 90, y: 290 }, { x: 560, y: 80 }];
const me = { x: 300, y: 150 };
let to: { x: number; y: number } | null = null;

const dark = new Dark('#0b1030', 960);   // the shadows are sharp, so more pixels than usual
let time = 0, scale = 1, left = 0, top = 0;

// The lamp goes where one points.
const point = (e: PointerEvent): void => { const k = canvas.width / innerWidth; to = { x: (e.clientX * k - left) / scale, y: (e.clientY * k - top) / scale }; };
canvas.addEventListener('pointerdown', point);
canvas.addEventListener('pointermove', (e) => { if (e.buttons) point(e); });

new Loop((dt) => {
  time += dt;
  const ax = keys.axis('left', 'right'), ay = keys.axis('up', 'down');
  if (ax || ay) to = null;
  const dx = to ? to.x - me.x : ax * 99, dy = to ? to.y - me.y : ay * 99, d = Math.hypot(dx, dy), step = Math.min(d, 220 * dt);
  if (d > 0) { me.x = clamp(me.x + (dx / d) * step, 8, W - 8); me.y = clamp(me.y + (dy / d) * step, 8, H - 8); }

  fillWindow(canvas);
  scale = Math.min(canvas.width / W, canvas.height / H);
  left = (canvas.width - W * scale) / 2; top = (canvas.height - H * scale) / 2;
  g.setTransform(scale, 0, 0, scale, left, top);
  for (let y = 0; y < H; y += 40) for (let x = 0; x < W; x += 40) { g.fillStyle = (x + y) % 80 ? '#5d9b62' : '#67a86c'; g.fillRect(x, y, 40, 40); }
  for (const w of walls) { if ('r' in w) disc(w.x, w.y, w.r!, '#d9c7a0'); else { g.fillStyle = '#d9c7a0'; g.fillRect(w.x, w.y, w.w!, w.h!); } }
  for (const f of fires) { disc(f.x, f.y, 11, '#ff7a3d'); disc(f.x, f.y + 2, 6, '#ffd23d'); }
  disc(me.x, me.y, 8, '#ff7aa8');

  dark.begin(0, 0, W, H, 0.9);
  for (const f of fires) dark.light(f.x, f.y, 120 + Math.sin(time * 9 + f.x) * 5);   // a round light
  dark.light(me.x, me.y, 260, 1, { shape: sight(me.x, me.y, 260, walls, 8) });      // one that walls stop
  dark.draw(g);
}).start();

function disc(x: number, y: number, r: number, color: string): void {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}
