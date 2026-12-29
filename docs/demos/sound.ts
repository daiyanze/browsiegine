import { Synth } from '@syndroo/engine';

const sound = new Synth({
  // wave, from Hz, to Hz, seconds, loudness
  jump: ['square', 220, 620, 0.16, 0.08],
  hit: ['sawtooth', 300, 60, 0.18, 0.16],
  // Several notes, the last number is how much later each one begins.
  coin: [['triangle', 880, 880, 0.08, 0.2], ['triangle', 1320, 1320, 0.22, 0.2, 0.08]],
  // Rushing air, good for bangs and steps.
  bang: [['hiss', 4000, 120, 0.45, 0.5], ['sine', 120, 40, 0.4, 0.5]],
});

const list = document.querySelector('#list')!;
for (const name of ['jump', 'hit', 'coin', 'bang'] as const) {
  const b = document.createElement('button');
  b.textContent = name;
  b.onclick = () => { sound.wake(); sound.play(name); };
  list.append(b);
}
