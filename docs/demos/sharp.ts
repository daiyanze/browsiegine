import { Loop, autoSharp, fillWindow, picture } from 'syndroo';

const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
let k = fillWindow(canvas);
addEventListener('resize', () => { k = fillWindow(canvas); });
autoSharp();

// Hold it, and every pixel takes time, as on a weak phone.
let held = false;
addEventListener('pointerdown', () => { held = true; });
addEventListener('pointerup', () => { held = false; });
addEventListener('pointercancel', () => { held = false; });

let turn = 0;
const loop = new Loop((dt) => {
  turn += dt;
  const until = performance.now() + (held ? 24 * picture.eased ** 2 : 0);
  while (performance.now() < until);
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#4c5f9e';
  g.fillRect(0, 0, innerWidth, innerHeight);
  g.fillStyle = '#ffd23d';
  g.beginPath();
  g.arc(innerWidth / 2 + Math.cos(turn * 2) * innerWidth * 0.35, innerHeight * 0.65, 18, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#fff';
  g.font = '700 18px sans-serif';
  g.textAlign = 'center';
  g.fillText(`${Math.round(picture.eased * 100)}%`, innerWidth / 2, innerHeight * 0.3);
});
loop.start();
