import { Controls, Loop, Menu, Thumbs, fillWindow } from 'syndroo';

const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
let k = fillWindow(canvas);
addEventListener('resize', () => { k = fillWindow(canvas); });

const panel = document.querySelector<HTMLElement>('#panel')!;
const rows = [...document.querySelectorAll<HTMLElement>('[data-ask]')];
const show = (open: boolean) => { controls.cancel(); panel.hidden = !open; };

// Every action once, with all that leads to it. Left and right are there already.
const controls = new Controls({
  jump: { keys: ['Space', 'KeyW', 'ArrowUp'], pad: ['south'] },   // and the touch button with data-b="jump"
  pause: { keys: ['KeyP'], pad: ['menu'], run: () => show(!!panel.hidden) },
  up: {}, down: {},                                               // this game has no use for them
}, {
  on: () => !!panel.hidden,
  thumbs: new Thumbs(document.querySelector('#pad')!, document.querySelector('#stick')!, () => {}),
  save: 'syndroo-demo-controls',
  change: (lost) => { hints(); if (lost) show(true); },
});
const menu = new Menu(controls.pad, () => (panel.hidden ? null : panel), () => show(false));

function hints(): void {
  document.body.dataset.device = controls.device;
  controls.caps();
  for (const b of rows) b.querySelector('kbd')!.textContent = controls.cap(b.dataset.ask as 'jump', controls.device === 'pad' ? 'pad' : 'keys');
}
hints();

for (const b of rows) b.onclick = async () => {
  b.classList.add('asked');
  await controls.ask(b.dataset.ask as 'jump');
  b.classList.remove('asked');
};
document.querySelector<HTMLElement>('#reset')!.onclick = () => controls.reset();
document.querySelector<HTMLElement>('#go')!.onclick = () => show(false);
document.querySelector<HTMLElement>('#open')!.onclick = () => show(true);

const me = { x: 200, y: 0, vy: 0, jumps: 0 };
const loop = new Loop((dt) => {
  controls.read();   // once for every picture, before the steps
  menu.read(dt);
  loop.steps(panel.hidden ? dt : 0, () => {
    me.x = Math.max(16, Math.min(innerWidth - 16, me.x + controls.move.x * 5));
    if (controls.hit('jump') && me.jumps < 2) { me.vy = 9.5; me.jumps++; }
    me.vy -= 0.5;
    me.y += me.vy;
    if (me.y <= 0) {
      if (me.vy < -9) controls.rumble(0.4, 0.06);
      me.y = me.vy = me.jumps = 0;
    }
    controls.flush();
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
