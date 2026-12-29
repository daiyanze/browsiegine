import { Keys, Loop, Menu, Pad, fillWindow, onPress } from '@syndroo/engine';

const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
let k = fillWindow(canvas);
addEventListener('resize', () => { k = fillWindow(canvas); });

const panel = document.querySelector<HTMLElement>('#panel')!;
const playing = () => !!panel.hidden;
const play = () => { panel.hidden = true; keys.clear(); pad.clear(); };
const pause = () => { panel.hidden = false; };

const keys = new Keys({ KeyA: 'left', KeyD: 'right', Space: 'jump' }, playing);
const pad = new Pad({ left: 'left', right: 'right', south: 'jump' }, playing, (lost) => {
  document.body.classList.toggle('gamepad', pad.active);   // which hints are shown
  pad.caps();                                              // and what the buttons are called
  if (lost) pause();                                       // its battery is empty, say
});
const menu = new Menu(pad, () => (playing() ? null : panel), play);

let colour = '#ffd23d';
for (const b of document.querySelectorAll<HTMLElement>('#colours button')) b.addEventListener('click', () => { colour = b.style.backgroundColor; });
document.querySelector('#go')!.addEventListener('click', play);
onPress((e) => { if (e.code === 'KeyP') pause(); });

const me = { x: 200, y: 0, vy: 0 };
const loop = new Loop((dt) => {
  pad.read();       // once for every picture, before the steps
  menu.read(dt);
  if (playing() && pad.pressed('menu')) pause();
  loop.steps(playing() ? dt : 0, () => {
    // The stick is finer than keys: pushed a little, one walks slowly.
    const side = pad.left.x || (pad.down('right') ? 1 : 0) - (pad.down('left') ? 1 : 0) || keys.axis('left', 'right');
    me.x = Math.max(16, Math.min(innerWidth - 16, me.x + side * 5));
    if (!me.y && (keys.hit('jump') || pad.hit('jump'))) me.vy = 9.5;
    me.vy -= 0.5;
    me.y += me.vy;
    if (me.y <= 0) me.y = me.vy = 0;
    keys.flush();
    pad.flush();
  });
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#4c5f9e';
  g.fillRect(0, 0, innerWidth, innerHeight);
  const floor = innerHeight * 0.7;
  g.fillStyle = '#131a33';
  g.fillRect(0, floor, innerWidth, innerHeight);
  g.fillStyle = colour;
  g.fillRect(me.x - 16, floor - 32 - me.y, 32, 32);
});
loop.start();
