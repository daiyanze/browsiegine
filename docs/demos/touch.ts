import { Controls, Drag, Loop, Menu, Pager, Zoom } from 'syndroo';

const $ = (id: string) => document.getElementById(id)!;
const zh = document.documentElement.lang.startsWith('zh'), say = (en: string, cn: string) => { $('said').textContent = zh ? cn : en; };
const button = (text: string, press?: () => void) => { const b = document.createElement('button'); b.textContent = text; if (press) b.onclick = press; return b; };

// What a finger does is an action like any other, and has a key and a button too.
const controls = new Controls({
  hit: { keys: ['Space'], pad: ['west'], touch: 'tap' }, dash: { keys: ['KeyX'], pad: ['north'], touch: 'double' }, charge: { keys: ['KeyC'], pad: ['r1'], touch: 'hold' },
}, { on: () => open === 'taps', swipe: $('pad') });
const SAYS: Record<string, [string, string]> = { hit: ['Tap!', '点'], dash: ['Twice!', '双击'], charge: ['Holding…', '按住…'], up: ['↑', '↑'], down: ['↓', '↓'], left: ['←', '←'], right: ['→', '→'] };

// A map to drag and zoom. What moves is the first child.
$('map').innerHTML = `<svg viewBox="0 0 300 300" preserveAspectRatio="xMidYMid slice"><rect width="300" height="300" fill="#2f6f9f"/><path d="M50 90C60 20 140 40 175 60S270 90 262 160 200 280 130 262 30 190 50 90z" fill="#7ce0b8"/><path d="M90 250q60-90 40-130t60-90" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="7 5"/>${[[90, 90], [170, 120], [130, 190], [220, 180]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="11" fill="#ffd23d"/><text x="${x}" y="${y! + 4}" text-anchor="middle" font-size="12" font-weight="700" fill="#131a33">${i + 1}</text>`).join('')}</svg>`;
const zoom = new Zoom($('map'), { controls, turn: true, max: 5, move: () => controls.move, tap: (x, y) => say(`Tapped the map at ${Math.round(x)}, ${Math.round(y)}`, `点了地图上的 ${Math.round(x)}, ${Math.round(y)}`) });

// Cards to drag. Both they and the places are buttons, so keys and a gamepad can move them as well.
for (const n of ['A', 'K', 'Q', 'J']) { const b = button(n); b.className = 'card'; $('hand').append(b); }
for (const id of ['hand', 'table']) { const b = button(zh ? '放这里' : 'Put here'); b.className = 'put'; $(id).append(b); }
new Drag($('cards'), { items: '.card', into: '.slot', drop: (card, slot) => { slot.prepend(card); say(`${card.textContent} was put down`, `放下了 ${card.textContent}`); } });

// Pages up and down.
['#7ce0b8', '#ffd23d', '#9fd0ff', '#d6c7ff'].forEach((c, i) => { const d = document.createElement('div'); d.style.background = c; d.append(`${i + 1}`, button(zh ? '喜欢' : 'Like', () => say(`Liked page ${i + 1}`, `喜欢第 ${i + 1} 页`))); $('tall').append(d); });
new Pager($('tall'), { way: 'y', controls, turn: (p) => say(`Page ${p + 1}`, `第 ${p + 1} 页`) });

// A list without an end, that can be pulled down.
const wait = (ms: number) => new Promise((f) => setTimeout(f, ms));
const fill = (n: number) => { for (let i = 0; i < n; i++) { const k = $('rows').children.length + 1; $('rows').append(button(zh ? `第 ${k} 行` : `Row ${k}`, () => say(`Chose row ${k}`, `选了第 ${k} 行`))); } };
fill(20);
new Pager($('rows'), {
  list: true, controls,
  more: async () => { await wait(300); fill(20); say(`${$('rows').children.length} rows`, `已有 ${$('rows').children.length} 行`); return $('rows').children.length < 200; },
  fresh: async () => { await wait(900); $('rows').replaceChildren(); fill(20); say('Loaded anew', '刷新好了'); },
  pull: (by) => { $('load').textContent = by < 1 ? (zh ? '下拉刷新' : 'Pull to reload') : zh ? '松手，刷新…' : 'Let go to reload…'; },
});

const TABS: Record<string, [string, string, string, string]> = {
  taps: ['Taps', '点按', 'Space, X, C and the arrows do the same', '键盘用空格、X、C 和方向键'], zoom: ['Map', '缩放', 'Drag, pinch, turn, tap twice. Or the wheel, + and −', '拖动、双指缩放旋转、双击；也可以滚轮、+ 和 −'],
  cards: ['Cards', '拖放', 'Drag a card, or press it and then a place', '拖一张牌，或者先点牌再点地方'], pages: ['Pages', '上下翻', 'Swipe up, roll the wheel, or Page Down', '往上滑、滚轮或 Page Down'], list: ['List', '长列表', 'Scrolls freely. Page Down goes on by a screen, R reloads', '自由滚动；Page Down 翻一屏，R 刷新'],
};
let open = 'taps';
const show = (name: string) => { open = name; for (const t of Object.keys(TABS)) $(t).hidden = t !== name; [...$('tabs').children].forEach((b, i) => b.classList.toggle('on', Object.keys(TABS)[i] === name)); say(TABS[name]![2], TABS[name]![3]); zoom.show(); };
for (const [name, [en, cn]] of Object.entries(TABS)) $('tabs').append(button(zh ? cn : en, () => show(name)));
show(open);

// The arrows and the cross lead from button to button, except where they do something themselves.
const menu = new Menu(controls.pad, () => document.body), WAYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
addEventListener('keydown', (e) => { const way = WAYS[e.code]; if (way && open !== 'taps' && open !== 'zoom') { e.preventDefault(); menu.move(way); } });
let word = 0;
const loop = new Loop((dt) => {
  controls.read();
  if (open !== 'taps') menu.read(dt);
  for (const a of Object.keys(SAYS)) if (controls.hit(a as 'hit')) { $('word').textContent = SAYS[a]![zh ? 1 : 0]; word = 1; }
  $('pad').classList.toggle('down', controls.down('charge'));
  if (word > 0 && !controls.down('charge') && (word -= dt) <= 0) $('word').textContent = zh ? '点、双击、长按、滑动' : 'Tap, tap twice, hold, swipe';
  controls.flush();
});
loop.start();
