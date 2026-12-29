import { Bits, Loop, fillWindow } from '@syndroo/engine';

const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
let k = fillWindow(canvas);
addEventListener('resize', () => { k = fillWindow(canvas); });

// A kind of its own next to the ones that are built in.
const bits = new Bits('#131a33', {
  chip: (c, b, u) => { c.save(); c.translate(b.x, b.y); c.rotate(b.turn ?? 0); c.fillStyle = b.color; c.fillRect(-b.r, -b.r / 2, b.r * 2 * u, b.r); c.restore(); },
});
const COLORS = ['#ffd23d', '#ff7aa8', '#8fa3d9', '#ffffff'];

function bang(x: number, y: number): void {
  bits.add({ kind: 'ring', x, y, r: 70, t: 0.35, color: '#ffd23d' });
  bits.add({ kind: 'star', x, y, r: 34, t: 0.25, color: '#ff7aa8' });
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2, v = 120 + Math.random() * 320;
    bits.add({ kind: 'chip', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, t: 0.8 + Math.random() * 0.5, r: 6, fall: 900, spin: 12 * Math.random() - 6, color: COLORS[i % 4] });
  }
  bits.add({ kind: 'word', x, y: y - 30, vy: -50, t: 0.8, r: 24, word: '-25', color: '#ffd23d' });
}
canvas.addEventListener('pointerdown', (e) => bang(e.clientX, e.clientY));

let next = 0;
new Loop((dt) => {
  // Now and then one by itself, until somebody else begins.
  if ((next -= dt) <= 0) { next = 2; bang(innerWidth * (0.25 + Math.random() * 0.5), innerHeight * 0.5); }
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#4c5f9e';
  g.fillRect(0, 0, innerWidth, innerHeight);
  bits.draw(g, dt);
}).start();
