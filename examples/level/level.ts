// The one kind of work this sample lets an AI make: a level for the hopper of examples/hop, which
// is nothing but a web page. It knows the AI only as something that fills in the fields.
import type { Kind, Of } from '../../src/workshop';
import { color, group, list, rows, text } from '../../src/workshop';

export const WIDE = 20;
/** In cells, a little less than two jumps of the hopper carry. */
const UP = 3;
const ACROSS = 2;
const DOWN = 12;
const SIGNS = 'ABCDEF';

const fields = group({
  title: text('name of the level', 16),
  story: text('what happened here and why the hopper climbs up, in one or two sentences', 90),
  sky: color('the background'),
  ledge: color('the plain ledges. Must stand out from the background'),
  signs: list('what is written on the big signs, in the order A, B, C and so on', text('a word or two', 10), 2, 6),
  map: rows('the level, seen from the side', {
    '.': 'air', '=': 'a plain ledge', A: 'the first sign, also a ledge. B to F are the others', B: 'the second', C: 'the third', D: 'the fourth', E: 'the fifth', F: 'the sixth',
  }, WIDE, 14, 32),
});
export type Level = Of<typeof fields>;
export interface Ledge { x: number; y: number; w: number; sign: number }

/** Letters of one kind next to each other are one ledge. */
export function ledges(map: string[]): Ledge[] {
  return map.flatMap((row, y) => [...row.matchAll(/=+|A+|B+|C+|D+|E+|F+/g)].map((m) => ({ x: m.index, y, w: m[0].length, sign: SIGNS.indexOf(m[0][0]) })));
}

function check(l: Level): string[] {
  const all = ledges(l.map);
  const say = (b: Ledge): string => `map[${b.y}], letters ${b.x} to ${b.x + b.w - 1}`;
  const wrong = all.filter((b) => b.w < 2 || (b.sign >= 0 && b.w < 4)).map((b) => `${say(b)}: too narrow, a ledge has 2 letters or more and a sign 4 or more`);
  for (const b of all) if (b.sign >= l.signs.length) wrong.push(`${say(b)}: there is no text for sign ${SIGNS[b.sign]}`);
  if (all.length < 10) wrong.push(`map: only ${all.length} ledges, at least 10 are needed`);
  // From the ground up, as the hopper would go.
  const found = new Set(all.filter((b) => b.y >= l.map.length - UP));
  const open = [...found];
  for (let a = open.pop(); a; a = open.pop()) for (const b of all) {
    if (found.has(b) || b.y < a.y - UP || b.y > a.y + DOWN || b.x > a.x + a.w + ACROSS || b.x + b.w < a.x - ACROSS) continue;
    found.add(b);
    open.push(b);
  }
  const lost = all.filter((b) => !found.has(b)).sort((a, b) => b.y - a.y);
  if (lost.length) wrong.push(`${lost.length} ledges cannot be reached. The lowest is ${say(lost[0])}. There must be another ledge at most ${UP} rows below it and at most ${ACROSS} letters to the side`);
  return wrong;
}

export const SAMPLE: Level = {
  title: '半夜的面包房',
  story: '烤箱忘了关，香味把星星都引来了。趁天亮前爬上屋顶，把它们收走。',
  sky: '#2b2350', ledge: '#ffb454',
  signs: ['面包房', '第一炉', '小心烫', '屋顶'],
  map: [
    '....................',
    '.......DDDDDD.......',
    '....................',
    '...===........===...',
    '....................',
    '........====........',
    '....................',
    '..CCCCC......====...',
    '....................',
    '.........===........',
    '....................',
    '====.........BBBBB..',
    '....................',
    '......=====.........',
    '....................',
    '.AAAAAA.......====..',
    '....................',
    '.........===........',
    '....................',
  ],
};

export const LEVEL: Kind<Level> = {
  about: `You make levels for a small platformer seen from the side. A round creature hops from ledge to ledge, from the ground at the bottom to the top, and collects stars that the game puts on the ledges by itself. It can jump twice in a row, which carries it ${UP} rows up and ${ACROSS} letters across. Ledges only hold from above, so it can jump up through them. It can smash ledges and signs by falling onto them.

What makes a good level: the shape of the map shows the theme, such as a tower, a ship or a staircase. There are 12 to 30 ledges, spread over the whole width and height, with rows of air between them. Going up there is a choice of ways. The signs are things that would hang in such a place, each used once.
Players from every country must understand it, so use nothing that only one country knows. Names, places and figures are made up, never from other games, films or books.`,
  fields, sample: SAMPLE, check,
};
