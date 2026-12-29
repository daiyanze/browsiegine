import { Rng, fillWindow, hashStr, keep, kept } from 'browsiegine';

const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
const button = document.querySelector('button')!;
button.textContent = '↻';
button.setAttribute('aria-label', 'New seed');

// What was kept may be old or broken, so it is checked before it is used.
const old = kept('docs.seed').seed;
let seed = typeof old === 'number' ? old : hashStr('browsiegine');

function draw(): void {
  const k = fillWindow(canvas);
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#4c5f9e';
  g.fillRect(0, 0, innerWidth, innerHeight);
  // The same seed always gives the same city.
  const rng = new Rng(seed);
  for (let x = 0; x < innerWidth;) {
    const w = 26 + rng.int(40), h = rng.range(0.2, 0.85) * innerHeight;
    g.fillStyle = rng.pick(['#131a33', '#25305c', '#35447a']);
    g.fillRect(x, innerHeight - h, w, h);
    g.fillStyle = '#ffd23d';
    for (let y = innerHeight - h + 10; y < innerHeight - 14; y += 16) for (let i = x + 7; i < x + w - 10; i += 12) if (rng.next() < 0.4) g.fillRect(i, y, 5, 7);
    x += w;
  }
  document.querySelector('output')!.textContent = String(seed);
}
button.onclick = () => { seed = Math.floor(Math.random() * 1e6); keep('docs.seed', { seed }); draw(); };
addEventListener('resize', draw);
draw();
