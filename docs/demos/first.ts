import { Bits, Keys, Loop, Rng, Synth, clamp, fillWindow, star } from '@syndroo/engine';

const W = 640, H = 360, SPEED = 260;
const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;

// Input: arrow keys or WASD. A finger or the mouse works too.
const sound = new Synth({ got: ['triangle', 520, 1040, 0.15, 0.2] });
const keys = new Keys({
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
}, () => true, () => sound.wake());
let finger: { x: number; y: number } | null = null;
canvas.addEventListener('pointerdown', (e) => { sound.wake(); canvas.setPointerCapture(e.pointerId); finger = place(e); });
canvas.addEventListener('pointermove', (e) => { if (finger) finger = place(e); });
canvas.addEventListener('pointerup', () => { finger = null; });

// State: plain data, and nothing but the step below changes it.
const rng = new Rng(7);
const me = { x: W / 2, y: H / 2, oldX: W / 2, oldY: H / 2 };
const goal = { x: 480, y: 120 };
let score = 0;

// Rules: 60 times a second on every machine.
function step(dx: number, dy: number): void {
  me.oldX = me.x;
  me.oldY = me.y;
  const d = Math.max(1, Math.hypot(dx, dy));
  me.x = clamp(me.x + (dx / d) * SPEED / 60, 16, W - 16);
  me.y = clamp(me.y + (dy / d) * SPEED / 60, 16, H - 16);
  if (Math.hypot(me.x - goal.x, me.y - goal.y) > 30) return;
  score++;
  sound.play('got');
  bits.puff(goal.x, goal.y, 14, '#ffd23d', 260);
  goal.x = rng.range(40, W - 40);
  goal.y = rng.range(60, H - 40);
}

// Picture: as often as the screen likes, in between the last two steps.
const bits = new Bits('#131a33');
let scale = 1, left = 0, top = 0;
function draw(between: number, dt: number): void {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#4c5f9e';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.setTransform(scale, 0, 0, scale, left, top);
  star(g, goal.x, goal.y, 15, '#ffd23d', 0, '#131a33');
  bits.draw(g, dt);
  const x = me.oldX + (me.x - me.oldX) * between;
  const y = me.oldY + (me.y - me.oldY) * between;
  g.fillStyle = '#ffffff';
  g.fillRect(x - 13, y - 13, 26, 26);
  g.font = '700 24px system-ui';
  g.fillText(String(score), 20, 36);
}

const loop = new Loop((dt) => {
  loop.steps(dt, () => {
    let dx = keys.axis('left', 'right'), dy = keys.axis('up', 'down');
    if (finger && Math.hypot(finger.x - me.x, finger.y - me.y) > 6) { dx = finger.x - me.x; dy = finger.y - me.y; }
    step(dx, dy);
    keys.flush();
  });
  draw(loop.between, dt);
});

function size(): void {
  fillWindow(canvas);
  scale = Math.min(canvas.width / W, canvas.height / H);
  left = (canvas.width - W * scale) / 2;
  top = (canvas.height - H * scale) / 2;
}
function place(e: PointerEvent): { x: number; y: number } {
  const k = canvas.width / innerWidth;
  return { x: (e.clientX * k - left) / scale, y: (e.clientY * k - top) / scale };
}
addEventListener('resize', size);
size();
loop.start();
