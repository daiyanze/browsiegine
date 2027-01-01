// Input, sound and picture. What counts is in rules.ts.
import { Bits, Guide, Loop, Shell, Synth, Thumbs, fillWindow, keep, kept, mix, star } from 'syndroo';
import { H, ME, ROCK, Round, STAR, W } from './rules';

const $ = (id: string) => document.getElementById(id)!;
const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
const INK = '#131a33', YELLOW = '#ffd23d';

// ---- sound: [wave, from Hz, to Hz, seconds, loudness] ----
const sound = new Synth({
  star: ['triangle', 520, 1040, 0.15, 0.2],
  dash: ['hiss', 3000, 400, 0.18, 0.16],
  hit: ['sawtooth', 220, 50, 0.4, 0.2],
});
// Browsers let sound begin only from a press.
for (const press of ['pointerdown', 'keydown']) addEventListener(press, () => sound.wake());

// ---- input: one set of actions for keyboard, touch and gamepad, and a page where players change the keys ----
const guide = new Guide({
  rows: (device) => [
    { what: '{{move|移动}}', acts: 'move', says: device === 'touch' ? '{{Left thumb|左手拇指}}' : undefined },
    { what: '{{dash through rocks|冲刺，能穿过石头}}', acts: 'dash' },
    { what: '{{pause|暂停}}', acts: 'pause' },
  ],
  words: () => ({
    title: '{{Controls|操作}}', close: '{{Done|好了}}', reset: '{{Reset|恢复默认}}', open: '{{open this page|打开这一页}}',
    change: '{{Click a key to change it|点一下按键就能换}}', press: '{{Press the new one. Escape keeps the old one|按新的键，Esc 不换}}',
  }),
});
const shell = new Shell({ title: $('title'), paused: $('paused'), done: $('done') }, {
  dash: { keys: ['Space'], pad: ['south'] },
}, {
  save: '__NAME__.keys',
  thumbs: new Thumbs($('pad'), $('stick'), () => sound.wake()),
  front: () => guide.front,
  back: () => guide.close(),
});
guide.attach(shell);

// ---- the round ----
let round = new Round(1);
let best = Number(kept('__NAME__.best').score) || 0;

function play(): void {
  round = new Round(Date.now() % 1e9);
  loop.reset();
  shell.show('play');
}
function end(): void {
  best = Math.max(best, round.score);
  keep('__NAME__.best', { score: best });
  $('result').textContent = String(round.score);
  $('best').textContent = String(best);
  shell.show('done');
}
$('start').onclick = $('again').onclick = play;
$('hold').onclick = () => shell.pause();
$('on').onclick = () => shell.resume();
$('leave').onclick = $('home').onclick = () => shell.show('title');

const bits = new Bits(INK);
const loop = new Loop((dt) => {
  shell.read(dt);
  if (shell.going) loop.steps(dt, () => {
    if (!shell.going) return;   // the round ended in the step before
    const { move } = shell.controls, { x, y } = round.star;
    const what = round.step(move.x, move.y, shell.controls.hit('dash'));
    shell.controls.flush();
    if (what) sound.play(what);
    if (what === 'star') bits.puff(x, y, 14, YELLOW, 260);
    if (what === 'hit') { bits.puff(round.me.x, round.me.y, 24, '#fff', 320); end(); }
  });
  // Behind the title and the pause nothing moves, so nothing has to be drawn.
  if (loop.due(shell.going)) draw(shell.going ? loop.between : 1, dt);
});

// ---- picture: between the last two steps, so that it is smooth on every screen ----
let scale = 1, left = 0, top = 0;
function size(): void {
  fillWindow(canvas);
  scale = Math.min(canvas.width / W, canvas.height / H);
  left = (canvas.width - W * scale) / 2;
  top = (canvas.height - H * scale) / 2;
}
function draw(between: number, dt: number): void {
  const { me, rocks } = round;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = INK;
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.setTransform(scale, 0, 0, scale, left, top);
  g.fillStyle = '#4c5f9e';
  g.fillRect(0, 0, W, H);
  star(g, round.star.x, round.star.y, STAR, YELLOW, 0, INK);
  g.lineWidth = 4;
  g.strokeStyle = INK;
  g.fillStyle = '#ff7a6b';
  for (const r of rocks) {
    g.beginPath();
    g.arc(mix(r.oldX, r.x, between), mix(r.oldY, r.y, between), ROCK, 0, Math.PI * 2);
    g.stroke();
    g.fill();
  }
  const x = mix(me.oldX, me.x, between), y = mix(me.oldY, me.y, between);
  g.fillStyle = round.dashing ? YELLOW : round.canDash ? '#fff' : '#c3cdf0';
  g.strokeRect(x - ME, y - ME, ME * 2, ME * 2);
  g.fillRect(x - ME, y - ME, ME * 2, ME * 2);
  bits.draw(g, dt);
  $('score').textContent = String(round.score);
}

addEventListener('resize', size);
size();
loop.start();
