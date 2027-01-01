import { Music } from 'syndroo';
import type { Note } from 'syndroo';

/** Hz of a note, in half tones from the A below middle C. */
const hz = (n: number) => 220 * 2 ** (n / 12);
const tone = (wave: OscillatorType, n: number, secs: number, loud: number, wait = 0): Note => [wave, hz(n), hz(n), secs, loud, wait];

const CHORDS = [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]];
const music = new Music({
  // Four beats to a chord: a low note, and the chord one note at a time.
  calm: { secs: 0.6, beat: (n) => {
    const c = CHORDS[Math.floor(n / 4) % 4];
    return [tone('sine', c[n % 3] + 12, 1.1, 0.16), ...(n % 4 ? [] : [tone('triangle', c[0] - 12, 2.2, 0.3)])];
  } },
  // The same chords, but the bass runs and there are drums.
  chase: { secs: 0.3, beat: (n) => {
    const c = CHORDS[Math.floor(n / 8) % 4];
    return [
      tone('triangle', c[0] - 12, 0.13, 0.35), tone('triangle', c[0], 0.13, 0.25, 0.15),
      n % 2 ? ['hiss', 7000, 900, 0.12, 0.2] : ['sine', 130, 45, 0.16, 0.6],
      ...(n % 4 === 3 ? [] : [tone('square', c[(n * 2) % 3] + 12, 0.2, 0.05)]),
    ];
  } },
}, 0.5);

const list = document.querySelector('#list')!;
const button = (text: string, press: () => void) => {
  const b = document.createElement('button');
  b.textContent = text;
  b.onclick = () => { music.wake(); press(); show(); };
  list.append(b);
  return b;
};
let held = false;
const hold = (on: boolean) => { held = on; music.hold(on); };
const tracks = (['calm', 'chase'] as const).map((name) => button(name, () => { hold(false); music.play(name, 2); }));
const pause = button('pause', () => hold(!held));
button('stop', () => { hold(false); music.stop(1.5); });
function show(): void {
  for (const b of tracks) b.ariaPressed = String(b.textContent === music.now);
  pause.ariaPressed = String(held);
}
show();
