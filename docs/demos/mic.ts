import { Loop, Mic, SenseError, fillWindow } from 'syndroo';

const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
let k = fillWindow(canvas);
addEventListener('resize', () => { k = fillWindow(canvas); });

const ask = document.querySelector<HTMLButtonElement>('#ask')!, asks = ask.textContent;
const mic = new Mic(() => { ask.hidden = false; ask.textContent = asks; });   // it was pulled out
ask.onclick = async () => {
  try {
    await mic.open();
    ask.hidden = true;
  } catch (e) {
    if (e instanceof SenseError) ask.textContent = ask.dataset[e.why] ?? ask.dataset.no!;
  }
};
let held = false;
canvas.onpointerdown = () => { held = true; };
onpointerup = onpointercancel = () => { held = false; };

/** How high the balloon is, 0 to 1, and the notes that were sung lately. */
let high = 0;
const notes: (number | null)[] = [];

const loop = new Loop((dt) => {
  const level = held ? 0.8 : mic.level, note = mic.pitch();
  high += ((level < 0.15 ? 0 : level) - high) * Math.min(1, dt * 4);
  notes.push(note);
  if (notes.length > innerWidth / 3) notes.shift();

  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#4c5f9e';
  g.fillRect(0, 0, innerWidth, innerHeight);
  // One octave is as high as the next, so notes are drawn by their logarithm.
  g.fillStyle = '#ffffff80';
  notes.forEach((f, i) => { if (f) g.fillRect(i * 3, innerHeight * (1 - Math.log2(f / 70) / 4), 3, 3); });
  const x = innerWidth / 2, y = innerHeight - 60 - high * (innerHeight - 110);
  g.strokeStyle = '#fff';
  g.beginPath();
  g.moveTo(x, y + 26);
  g.lineTo(x, y + 60);
  g.stroke();
  g.fillStyle = '#ff8fb0';
  g.beginPath();
  g.ellipse(x, y, 22, 28, 0, 0, 7);
  g.fill();
  g.fillStyle = '#fff';
  g.font = '600 16px system-ui';
  g.fillText(note ? `${Math.round(note)} Hz` : '', 16, 28);
});
loop.start();
