import { Choice, Loop, Shell } from 'syndroo';

const $ = (id: string) => document.getElementById(id)!;
const zh = document.documentElement.lang.startsWith('zh');
const COLOURS = { sun: '#ffd23d', leaf: '#5fd38d', plum: '#c78bff' };
type Hero = keyof typeof COLOURS;
const HEROES = Object.keys(COLOURS) as Hero[], MAPS = ['beach', 'city', 'moon'] as const;
const T = zh
  ? { sun: '阳阳：跑得快', leaf: '叶子：跳得高', plum: '李子：不怕摔', levels: ['简单', '普通', '困难'], beach: '海边', city: '城市', moon: '月球', locked: '赢一次才开' }
  : { sun: 'Sunny runs fast', leaf: 'Leaf jumps high', plum: 'Plum never gets hurt', levels: ['Easy', 'Normal', 'Hard'], beach: 'Beach', city: 'City', moon: 'Moon', locked: 'win once' };

function face(h: Hero): HTMLCanvasElement {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = c.height = 48;
  g.fillStyle = COLOURS[h];
  g.beginPath(); g.arc(24, 24, 22, 0, 7); g.fill();
  g.fillStyle = '#131a33';
  g.fillRect(14, 18, 5, 9); g.fillRect(29, 18, 5, 9);
  return c;
}
const about = () => { $('about').textContent = T[hero.value]; };

let wins = 0;
const hero = new Choice<Hero>($('heroes'), { of: HEROES, save: 'syndroo-docs-hero', draw: face, name: (h) => T[h], change: about, twice: () => play() });
const level = new Choice($('levels'), { of: [0, 1, 2], usual: 1, save: 'syndroo-docs-level', draw: (n) => T.levels[n] });
const map = new Choice($('maps'), { of: MAPS, save: 'syndroo-docs-map', may: (m) => m !== 'moon' || wins > 0, draw: (m) => (m === 'moon' && !wins ? `${T.moon} (${T.locked})` : T[m]) });
about();

const shell = new Shell({ title: $('title'), paused: $('paused'), done: $('done') }, {});
function play(): void {
  wins++;
  $('won').textContent = `${T[hero.value]} · ${T.levels[level.value]} · ${T[map.value]}`;
  map.show();
  shell.show('done');
}
$('start').onclick = play;
$('again').onclick = () => shell.show('title');
new Loop((dt) => shell.read(dt)).start();
