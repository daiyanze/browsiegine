import { Assets, AssetsError, Clips, Figures, Loop, fillWindow } from 'syndroo';

const at = (id: string) => document.getElementById(id)!;
const panel = at('panel'), says = at('says'), go = at('go') as HTMLButtonElement, bar = at('bar') as HTMLProgressElement;

const files = new Assets({
  pictures: { hopper: ['files/stand.png', 'files/jump.png'] },
  sounds: { jump: 'files/jump.wav', land: ['files/land-1.wav', 'files/land-2.wav'] },
}, (progress) => { bar.value = progress; });

go.onclick = async () => {
  go.disabled = true;
  try {
    await files.load();
    await play();
  } catch (e) {
    if (!(e instanceof AssetsError)) throw e;
    // The next press loads only what is still missing.
    says.textContent = at('missing').innerHTML + (e.pictures.length + e.sounds.length);
    go.textContent = at('again').innerHTML;
    go.disabled = false;
  }
};

async function play(): Promise<void> {
  const art = new Figures<'hopper'>(11, 9, 5.5, 9);
  await art.load({ hopper: files.picture('hopper') });
  const sound = new Clips({ jump: files.sound('jump'), land: files.sound('land') });
  panel.hidden = true;
  at('hint').hidden = false;

  const canvas = document.querySelector('canvas')!, g = canvas.getContext('2d')!;
  let k = fillWindow(canvas), y = 0, vy = 0;
  addEventListener('resize', () => { k = fillWindow(canvas); });
  const jump = () => { sound.wake(); if (!y) { vy = 620; sound.play('jump', 0.5); } };
  addEventListener('pointerdown', jump);
  addEventListener('keydown', (e) => { if (e.code === 'Space' && !e.repeat) jump(); });

  new Loop((dt) => {
    vy -= 1700 * dt;
    if (y > 0 && y + vy * dt <= 0) sound.play('land', 0.7);
    y = Math.max(0, y + vy * dt);
    if (!y) vy = 0;
    const floor = innerHeight * 0.75;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.fillStyle = '#4c5f9e';
    g.fillRect(0, 0, innerWidth, innerHeight);
    g.fillStyle = '#131a33';
    g.fillRect(0, floor, innerWidth, innerHeight);
    art.draw(g, 'hopper', y ? 1 : 0, '#131a33', { x: innerWidth / 2, y: floor - y, size: 7 });
  }).start();
}
