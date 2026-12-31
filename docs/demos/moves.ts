import { Bits, Figures, Keys, Loop, Moves, Tween, clamp, ease, fillWindow, mix, words } from 'syndroo';

const W = 640, FLOOR = 270, INK = '#131a33';
const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
const bits = new Bits(INK);
const keys = new Keys({ ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'hit', KeyJ: 'hit' }, () => true);
let tapped: number | null = null;
canvas.addEventListener('pointerdown', (e) => { tapped = e.clientX / innerWidth * W; });

// Six pictures of 17 by 12 pixels: one to stand, two to walk and three to strike. Yours would be PNGs.
const HEAD = ['..aaaaaaa', '.awwwwwwwa', '.awwwwwwwa', '.aaaaaaaaa', '.aawkawkaa', '.aapaaapaa', '..aaaaaaa'];
const LEGS = [['..aa...aa', '..aa...aa'], ['.aa.....aa', '.aa......'], ['...aa.aa', '......aa']];
const ARMS: Record<string, string>[] = [{}, { 7: '.yy', 6: 'yy' }, { 4: '.............yyyy', 5: '..........yyyyyyy', 6: '.............yyyy' }, { 8: '...........yy', 7: '..........yyy' }];
const INKS: Record<string, string> = { a: '#8fa3d9', w: '#f7f9ff', k: INK, p: '#ff7aa8', y: '#ffd23d' };
function paint(legs: number, arm: number): string {
  const c = document.createElement('canvas');
  c.width = 17; c.height = 12;
  const p = c.getContext('2d')!;
  const put = (row: string, y: number) => [...row].forEach((k, x) => { if (INKS[k]) { p.fillStyle = INKS[k]; p.fillRect(x, y, 1, 1); } });
  HEAD.forEach((row, y) => put(row, y + 3));
  LEGS[legs].forEach((row, y) => put(row, y + 10));
  for (const y in ARMS[arm]) put(ARMS[arm][y], +y + 2);
  return c.toDataURL();
}
const art = new Figures<'hopper'>(17, 12, 5.5, 12);
await art.load({ hopper: [paint(0, 0), paint(1, 0), paint(2, 0), paint(1, 1), paint(1, 2), paint(0, 3)] });

const look = new Moves({
  stand: { show: [0] },
  walk: { show: [1, 0, 2, 0], secs: 0.09 },
  hit: { show: [3, 4, 5], secs: [0.1, 0.12, 0.1] },   // draws back, strikes, comes to rest
}, 'stand');

const me = { x: 150, face: 1, to: null as number | null };
const POST = 430;
const bend = new Tween(0), word = new Tween(0), row = new Tween(0);
let count = 0;
row.to(1, 0.6, ease.out, 0.3);

const loop = new Loop((dt) => {
  if (tapped !== null) { if (Math.abs(tapped - me.x) < 130) look.play('hit'); else me.to = tapped; if (tapped !== me.x) me.face = Math.sign(tapped - me.x); tapped = null; }
  if (keys.hit('hit')) look.play('hit');
  let side = keys.axis('left', 'right');
  if (side) me.to = null; else if (me.to !== null) { side = Math.sign(me.to - me.x); if (Math.abs(me.to - me.x) < 6) { me.to = null; side = 0; } }
  if (look.busy) side = 0;
  me.x = clamp(me.x + side * 190 * dt, 40, W - 40);
  if (side) me.face = side;
  keys.flush();

  look.be(side ? 'walk' : 'stand');
  const other = look.step(dt);
  if (other && look.now === 'walk' && look.picture) bits.puff(me.x - me.face * 14, FLOOR, 2);
  if (other && look.picture === 4 && Math.abs(me.x + me.face * 65 - POST) < 60) {
    count++;
    bend.set(me.face * 0.5).to(0, 0.9, ease.spring);
    word.set(0).to(1, 0.3, ease.back).after(0, 0.25, ease.in, 0.6);
    bits.add({ kind: 'star', x: POST, y: FLOOR - 80, r: 26, t: 0.2, color: '#ffd23d' });
  }

  const k = fillWindow(canvas);
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#4c5f9e';
  g.fillRect(0, 0, innerWidth, innerHeight);
  g.setTransform(k * innerWidth / W, 0, 0, k * innerWidth / W, 0, k * (innerHeight - 320 * innerWidth / W) / 2);
  g.fillStyle = INK;
  g.fillRect(0, FLOOR, W, 900);

  g.save();
  g.translate(POST, FLOOR);
  g.rotate(bend.step(dt));
  g.fillRect(-13, -110, 26, 110);
  g.fillStyle = '#ff7aa8';
  g.fillRect(-9, -106, 18, 106);
  g.restore();

  art.draw(g, 'hopper', look.picture, INK, { x: me.x, y: FLOOR, face: me.face, size: 7 });
  bits.draw(g, dt);

  // Slides in from the left at the start, one after the other.
  row.step(dt);
  for (let i = 0; i < 3; i++) {
    const x = mix(-60, 34 + i * 38, ease.out(row.now * 2 - i * 0.5));
    g.fillStyle = INK; g.fillRect(x - 15, 19, 30, 30);
    g.fillStyle = count > i ? '#ffd23d' : '#8fa3d9'; g.fillRect(x - 11, 23, 22, 22);
  }
  const big = word.step(dt);
  if (big > 0) words(g, `× ${count}`, POST, 110, 44 * big, '#ffd23d', INK);
});
loop.start();
