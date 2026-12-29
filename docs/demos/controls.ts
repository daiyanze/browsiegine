import { Keys, Loop, Thumbs, fillWindow } from '@syndroo/engine';

const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
let k = fillWindow(canvas);
addEventListener('resize', () => { k = fillWindow(canvas); });

const keys = new Keys({ ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'jump', ArrowUp: 'jump', KeyW: 'jump' }, () => true);
const thumbs = new Thumbs<'jump'>(document.querySelector('#pad')!, document.querySelector('#stick')!, () => {});

// Both ways to play end up as the same few values, and the rules see nothing else.
let wasDown = false;
function read(): { side: number; jump: boolean } {
  const s = thumbs.pulled, down = thumbs.take().has('jump');
  const jump = keys.hit('jump') || (down && !wasDown);
  wasDown = down;
  return { side: s && Math.abs(s.dx) > 8 ? Math.sign(s.dx) : keys.axis('left', 'right'), jump };
}

const me = { x: 200, y: 0, vy: 0, jumps: 0 };
const loop = new Loop((dt) => {
  loop.steps(dt, () => {
    const { side, jump } = read();
    me.x = Math.max(16, Math.min(innerWidth - 16, me.x + side * 5));
    if (jump && me.jumps < 2) { me.vy = 9.5; me.jumps++; }
    me.vy -= 0.5;
    me.y += me.vy;
    if (me.y <= 0) { me.y = me.vy = me.jumps = 0; }
    keys.flush();
  });
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#4c5f9e';
  g.fillRect(0, 0, innerWidth, innerHeight);
  const floor = innerHeight * 0.62;
  g.fillStyle = '#131a33';
  g.fillRect(0, floor, innerWidth, innerHeight);
  g.fillStyle = me.jumps === 2 ? '#ffd23d' : '#fff';
  g.fillRect(me.x - 16, floor - 32 - me.y, 32, 32);
});
loop.start();
