import { fillWindow } from '@syndroo/engine';
import { group, make, rows, type Ask, type Kind, type Of } from '@syndroo/engine/workshop';

declare const words: { write: string; wrong: string; done: string };
const WIDE = 16, HIGH = 7;
const canvas = document.querySelector('canvas')!;
const g = canvas.getContext('2d')!;
const button = document.querySelector('button')!;
const output = document.querySelector('output')!;

const fields = group({ map: rows('a cave', { '.': 'floor', '#': 'wall' }, WIDE, HIGH, HIGH) });
type Cave = Of<typeof fields>;

/** All the floor one can walk to from the top left. */
function reached(map: string[]): Set<string> {
  const seen = new Set<string>(), next = [[0, 0]];
  for (let at = next.pop(); at; at = next.pop()) {
    const [x, y] = at;
    if (map[y]?.[x] !== '.' || seen.has(`${x},${y}`)) continue;
    seen.add(`${x},${y}`);
    next.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return seen;
}
const CAVE: Kind<Cave> = {
  about: 'A cave seen from above. The way goes from the top left to the bottom right.',
  fields,
  sample: { map: Array.from({ length: HIGH }, () => '.'.repeat(WIDE)) },
  check: ({ map }) => (reached(map).has(`${WIDE - 1},${HIGH - 1}`) ? [] : ['no way from the top left to the bottom right']),
};

// Not a real AI. It forgets the doors at first, and puts them in when it is told what is wrong.
// With `connect` from the workshop, the AI of the player goes in its place.
const madeUp: Ask = async (turns, { onText } = {}) => {
  const doors = turns.length > 1;
  const gaps = Array.from({ length: WIDE }, () => Math.floor(Math.random() * HIGH));
  const map = Array.from({ length: HIGH }, (_, y) => Array.from({ length: WIDE }, (_, x) => (x % 3 === 2 && !(doors && gaps[x] === y) ? '#' : '.')).join(''));
  const text = JSON.stringify({ map });
  const wait = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  await wait(doors ? 1800 : 200);
  for (let i = 6; i < text.length; i += 6) { onText?.(text.slice(0, i)); await wait(40); }
  return { text, cut: false };
};

let map: string[] = [];
function draw(): void {
  const k = fillWindow(canvas);
  g.setTransform(k, 0, 0, k, 0, 0);
  g.fillStyle = '#4c5f9e';
  g.fillRect(0, 0, innerWidth, innerHeight);
  const s = Math.min((innerWidth - 24) / WIDE, (innerHeight - 96) / HIGH), left = (innerWidth - s * WIDE) / 2;
  const seen = reached(map);
  for (let y = 0; y < HIGH; y++) for (let x = 0; x < WIDE; x++) {
    const c = map[y]?.[x];
    g.fillStyle = c === '#' ? '#131a33' : seen.has(`${x},${y}`) ? '#ffd23d' : c ? '#8fa3d9' : '#5a6db0';
    g.fillRect(left + x * s + 1, 14 + y * s + 1, s - 2, s - 2);
  }
}
const say = (text: string, go: number): void => { output.textContent = text.replace('#', String(go)); };

async function go(): Promise<void> {
  button.disabled = true;
  const { made, tries } = await make(madeUp, CAVE, {
    wish: 'a cave with many rooms',
    language: 'English',
    onProgress: (p) => {
      if (p.at === 'write' && !p.text) return;   // It has not begun yet.
      if (p.at === 'write') map = p.text.match(/[.#]+/g) ?? [];
      say(words[p.at], p.go);
      draw();
    },
  });
  map = made.map;
  say(words.done, tries);
  draw();
  button.disabled = false;
}
button.onclick = () => { void go(); };
addEventListener('resize', draw);
void go();
