import { Bits, Camera, Figures, Keys, Loop, clamp, fillWindow, words } from '@syndroo/engine';

const W = 1600, H = 420, FLOOR = 340;
const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
const cam = new Camera(W, H, 300);
const bits = new Bits('#131a33');
const keys = new Keys({ ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'jump', ArrowUp: 'jump', KeyW: 'jump' }, () => true);
let tapped: number | null = null;
canvas.addEventListener('pointerdown', (e) => { tapped = e.clientX; });

// A picture of 11 by 9 pixels that stands on its lowest row. Yours would be a PNG.
const ROWS = ['..aaaaaaa..', '.awwwwwwwa.', '.awwwwwwwa.', '.aaaaaaaaa.', '.aawkawkaa.', '.aapaaapaa.', '..aaaaaaa..', '..aa...aa..', '..aa...aa..'];
const INK: Record<string, string> = { a: '#8fa3d9', w: '#f7f9ff', k: '#131a33', p: '#ff7aa8' };
function paint(): string {
  const c = document.createElement('canvas');
  c.width = 11; c.height = 9;
  const p = c.getContext('2d')!;
  ROWS.forEach((row, y) => [...row].forEach((k, x) => { if (INK[k]) { p.fillStyle = INK[k]; p.fillRect(x, y, 1, 1); } }));
  return c.toDataURL();
}
const art = new Figures<'hopper'>(11, 9, 5.5, 9);
await art.load({ hopper: [paint()] });

const me = { x: 300, y: 0, vx: 0, vy: 0, face: 1, squash: 0, walk: 0 };
const loop = new Loop((dt) => {
  let side = keys.axis('left', 'right'), jump = keys.hit('jump');
  if (tapped !== null) { side = tapped < innerWidth / 2 ? -1 : 1; me.vx = side * 420; jump = true; tapped = null; }
  me.vx += (side * 320 - me.vx) * Math.min(1, dt * (me.y ? 1.5 : 12));
  me.x = clamp(me.x + me.vx * dt, 30, W - 30);
  if (side) me.face = side;
  if (jump && !me.y) me.vy = 760;
  me.vy -= 1900 * dt;
  me.y += me.vy * dt;
  if (me.y <= 0) {
    if (me.vy < -400) { me.squash = 1; cam.shake(9); bits.puff(me.x, FLOOR, 10); bits.add({ kind: 'word', x: me.x, y: FLOOR - 90, vy: -60, t: 0.7, r: 26, word: '+10', color: '#ffd23d' }); }
    me.y = me.vy = 0;
  }
  me.squash = Math.max(0, me.squash - dt * 5);
  me.walk += Math.abs(me.vx) * dt * 0.05;
  keys.flush();

  fillWindow(canvas);
  cam.scale = canvas.height / H;
  cam.glide(me.x + me.face * 60, H / 2, dt, 5);
  cam.frame(canvas.width / cam.scale, H);
  cam.settle(dt);
  const [jx, jy] = cam.jitter();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#4c5f9e';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.setTransform(cam.scale, 0, 0, cam.scale, cam.ox + jx, cam.oy + jy);
  g.fillStyle = '#131a33';
  g.fillRect(-20, FLOOR, W + 40, H);
  for (let x = 200; x < W; x += 200) words(g, String(x), x, FLOOR + 36, 20, '#8fa3d9');
  art.draw(g, 'hopper', 0, '#131a33', {
    x: me.x, y: FLOOR - me.y - (me.y ? 0 : Math.abs(Math.sin(me.walk)) * 6), face: me.face, size: 7,
    wide: 1 + me.squash * 0.25, tall: 1 - me.squash * 0.3, lean: -me.vx * me.face * 0.0004,
  });
  bits.draw(g, dt);
});
loop.start();
