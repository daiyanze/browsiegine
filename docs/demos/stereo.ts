import { Loop, Stereo, fillWindow } from '@syndroo/engine';

const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
let k = fillWindow(canvas);
addEventListener('resize', () => { k = fillWindow(canvas); });

const sound = new Stereo({ step: [['hiss', 1600, 200, 0.12, 0.8], ['sine', 130, 60, 0.1, 0.7]] });

// You sit in the middle. Whoever walks behind the wall on the right sounds duller.
const walker = { x: 80, y: 60, next: 0 };
canvas.addEventListener('pointerdown', (e) => { sound.wake(); go(e); });
canvas.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') go(e); });
function go(e: PointerEvent): void { walker.x = e.clientX; walker.y = e.clientY; }

const loop = new Loop((dt) => {
  const w = innerWidth, h = innerHeight, wall = w * 0.75;
  const dx = walker.x - w / 2, dy = walker.y - h / 2;
  if ((walker.next -= dt) <= 0) {
    walker.next = 0.42;
    const far = Math.hypot(dx, dy);
    sound.play('step', Math.max(0, 1 - far / w), dx / (w / 2), walker.x > wall, 0.9 + Math.random() * 0.2);
  }
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#4c5f9e';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#131a33';
  g.fillRect(wall - 6, h * 0.15, 12, h * 0.7);
  dot(w / 2, h / 2, 14, '#fff');
  dot(walker.x, walker.y, 11 + (walker.next > 0.3 ? 4 : 0), '#ffd23d');
});
function dot(x: number, y: number, r: number, color: string): void {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}
loop.start();
