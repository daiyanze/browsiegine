import { Loop, fillWindow } from '@syndroo/engine';

const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
let k = fillWindow(canvas);
addEventListener('resize', () => { k = fillWindow(canvas); });

// Only eight steps a second, to make the difference easy to see.
let old = 0, now = 0;
const loop = new Loop((dt) => {
  loop.steps(dt, () => { old = now; now += 1 / 24; });
  const smooth = old + (now - old) * loop.between;
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#4c5f9e';
  g.fillRect(0, 0, innerWidth, innerHeight);
  ball(now, innerHeight * 0.3, '#ff7aa8');      // drawn where the last step left it
  ball(smooth, innerHeight * 0.7, '#ffd23d');   // drawn between the last two steps
}, 8);

function ball(turn: number, y: number, color: string): void {
  const room = innerWidth / 2 - 40;
  g.fillStyle = color;
  g.beginPath();
  g.arc(innerWidth / 2 - Math.cos(turn * Math.PI) * room, y, 18, 0, Math.PI * 2);
  g.fill();
}
loop.start();
