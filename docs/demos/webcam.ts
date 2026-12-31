import { Loop, Rng, SenseError, Webcam, fillWindow } from 'syndroo';

const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
let k = fillWindow(canvas);
addEventListener('resize', () => { k = fillWindow(canvas); });

const ask = document.querySelector<HTMLButtonElement>('#ask')!, asks = ask.textContent;
const cam = new Webcam(() => { ask.hidden = false; ask.textContent = asks; });   // it was pulled out
ask.onclick = async () => {
  try {
    await cam.open();
    ask.hidden = true;
  } catch (e) {
    if (e instanceof SenseError) ask.textContent = ask.dataset[e.why] ?? ask.dataset.no!;
  }
};
/** Without a camera a finger or the mouse pops them. */
let finger: { x: number; y: number } | null = null;
canvas.onpointermove = canvas.onpointerdown = (e) => { finger = { x: e.clientX, y: e.clientY }; };

const R = 30;
const rng = new Rng(3);
const bubble = () => ({ x: rng.range(0.1, 0.9), y: rng.range(0.1, 0.9), age: 0 });
const bubbles = Array.from({ length: 6 }, bubble);
let popped = 0;

const loop = new Loop((dt) => {
  const w = innerWidth, h = innerHeight;
  cam.look(w / h);                         // the same shape as it is drawn
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#4c5f9e';
  g.fillRect(0, 0, w, h);
  cam.draw(g, 0, 0, w, h);
  bubbles.forEach((b, i) => {
    b.age += dt;
    b.y -= dt * 0.03;
    const x = b.x * w, y = b.y * h;
    const waved = cam.stir(b.x - R / w, b.y - R / h, (2 * R) / w, (2 * R) / h) > 0.3;
    const poked = !!finger && Math.hypot(finger.x - x, finger.y - y) < R;
    // A new one can be seen for a moment before it can be popped.
    if (b.age > 0.6 && (waved || poked)) { popped++; bubbles[i] = bubble(); }
    if (b.y < -0.1) bubbles[i] = { ...bubble(), y: 1.05 };
    g.fillStyle = '#7ce0b8a0';
    g.strokeStyle = '#fff';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(x, y, R * Math.min(1, b.age * 3), 0, 7);
    g.fill();
    g.stroke();
  });
  finger = null;
  g.fillStyle = '#fff';
  g.font = '600 28px system-ui';
  g.fillText(String(popped), 16, 36);
});
loop.start();
