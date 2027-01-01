import { Guide, Loop, Shell, Thumbs, fillWindow } from 'syndroo';

const $ = (id: string) => document.getElementById(id)!;
const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
let k = fillWindow(canvas);
addEventListener('resize', () => { k = fillWindow(canvas); });

const zh = document.documentElement.lang.startsWith('zh');
const T = zh
  ? { play: '开始', paused: '暂停', on: '继续', pause: '暂停', jumpB: '跳', walk: '走', thumb: '左手拇指', jump: '跳，空中能再跳一次' }
  : { play: 'Play', paused: 'Paused', on: 'Go on', pause: 'Pause', jumpB: 'Jump', walk: 'walk', thumb: 'Left thumb', jump: 'jump, twice in the air' };
for (const el of document.querySelectorAll<HTMLElement>('[data-t]')) el.textContent = T[el.dataset.t as 'play'];

const guide = new Guide({
  rows: (device) => [
    { what: T.walk, acts: device === 'pad' ? 'move' : ['left', 'right'], says: device === 'touch' ? T.thumb : undefined },
    { what: T.jump, acts: 'jump' },
    { what: T.pause, acts: 'pause' },
  ],
  words: () => (zh ? { title: '操作', close: '好了', reset: '恢复默认', change: '点一下按键就能换', press: '按新的键，Esc 不换', open: '打开这一页' } : {}),
});
const shell = new Shell({ title: $('title'), paused: $('paused'), done: $('done') }, { jump: { keys: ['Space'], pad: ['south'] }, up: {}, down: {} }, {
  save: 'syndroo-docs-guide-keys',
  thumbs: new Thumbs($('pad'), $('stick'), () => {}),
  front: () => guide.front,
  back: () => guide.close(),
});
guide.attach(shell);
$('start').onclick = () => shell.show('play');
$('on').onclick = () => shell.resume();
$('hold').onclick = () => shell.pause();

let x = innerWidth / 2, y = 0, up = 0, jumps = 0;
const loop = new Loop((dt) => {
  shell.read(dt);
  if (shell.going) loop.steps(dt, () => {
    x = Math.max(20, Math.min(innerWidth - 20, x + shell.controls.move.x * 6));
    if (shell.controls.hit('jump') && jumps < 2) { up = 11; jumps++; }
    shell.controls.flush();
    y = Math.max(0, y + up);
    if (y) up -= 0.6; else up = jumps = 0;
  });
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#4c5f9e';
  g.fillRect(0, 0, innerWidth, innerHeight);
  g.fillStyle = '#ffd23d';
  g.fillRect(x - 20, innerHeight * 0.75 - 40 - y, 40, 40);
  g.fillStyle = '#fff';
  g.fillRect(0, innerHeight * 0.75, innerWidth, 6);
});
loop.start();
