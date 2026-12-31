import { Loop, Shell, Thumbs, fillWindow } from 'syndroo';

const $ = (id: string) => document.getElementById(id)!;
const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
let k = fillWindow(canvas);
addEventListener('resize', () => { k = fillWindow(canvas); });

const shell = new Shell({ title: $('title'), paused: $('paused'), done: $('done') }, {}, {
  thumbs: new Thumbs($('pad'), $('stick'), () => {}),
  change: (now) => { if (now === 'done') $('result').textContent = String(caught); },
});

let me = 0, caught = 0, drop = { x: 0, y: 0 };
const next = () => { drop = { x: 20 + Math.random() * (innerWidth - 40), y: -20 }; };
function start(): void {
  me = innerWidth / 2; caught = 0;
  next();
  loop.reset();
  shell.show('play');
}
for (const id of ['start', 'again']) $(id).onclick = start;
for (const id of ['leave', 'home']) $(id).onclick = () => shell.show('title');
$('hold').onclick = () => shell.pause();
$('on').onclick = () => shell.resume();

const loop = new Loop((dt) => {
  shell.read(dt);   // once for every picture, before the steps
  const floor = innerHeight * 0.75;
  if (shell.going) loop.steps(dt, () => {
    me = Math.max(40, Math.min(innerWidth - 40, me + shell.controls.move.x * 9));
    shell.controls.flush();
    drop.y += 3 + caught * 0.25;
    if (drop.y < floor - 10) return;
    if (Math.abs(drop.x - me) < 52) { caught++; next(); } else if (shell.going) shell.show('done');
  });
  $('score').textContent = String(caught);
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#4c5f9e';
  g.fillRect(0, 0, innerWidth, innerHeight);
  g.fillStyle = '#fff';
  g.fillRect(me - 40, floor, 80, 14);
  g.fillStyle = '#ffd23d';
  g.fillRect(drop.x - 12, drop.y - 12, 24, 24);
});
loop.start();
