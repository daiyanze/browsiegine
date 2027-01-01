// A page on which an AI makes levels for the hopper. The player says where the AI is and picks one
// of its models. What comes out is put on the page as ordinary elements, and examples/hop plays it.
import type { Ask, Model, Trouble } from '../../src/workshop';
import { LinkError, MakeError, PLACES, Shelf, connect, findModels, keepLink, keptLink, make } from '../../src/workshop';
import type { Level } from './level';
import { LEVEL, SAMPLE, WIDE, ledges } from './level';

declare const hop: () => void;
const LINK = 'level-ai';
const $ = <E extends HTMLElement>(id: string): E => document.getElementById(id) as E;
const el = (tag: string, text = '', of = ''): HTMLElement => { const e = document.createElement(tag); e.textContent = text; e.className = of; return e; };
const press = (text: string, then: () => void, of = ''): HTMLElement => { const b = el('button', text, of); (b as HTMLButtonElement).type = 'button'; b.addEventListener('click', then); return b; };

const TROUBLE: Record<Trouble, string> = {
  address: '这个地址不能用。要写完整的网址；除了自己电脑上的模型，都要用 https 开头。',
  unreachable: '连不上。可能是地址不对、网络断了，或者这家接口不让网页直接调用。用自己电脑上的模型时，先打开它，并允许网页访问。',
  key: '密钥不对，或者没有权限。',
  missing: '这个地址没有给出模型列表。检查地址，或者在下面直接写模型的名字。',
  limit: '用得太快，或者账户里没有余额了。',
  declined: 'AI 不愿意做这个，换个说法试试。',
  busy: '对方的服务暂时出了问题，过一会儿再试。',
  odd: '对方没有接受这次请求。',
};

// ---- the AI -------------------------------------------------------------------------

const url = $<HTMLInputElement>('url'), key = $<HTMLInputElement>('key'), save = $<HTMLInputElement>('save');
const pick = $<HTMLSelectElement>('model'), sift = $<HTMLInputElement>('sift'), named = $<HTMLInputElement>('named');
let models: Model[] = [];
let had = keptLink(LINK);
let look: AbortController | null = null;

const said = (id: string, text: string, bad = false): void => { $(id).textContent = text; $(id).className = bad ? 'bad' : ''; };
const explain = (e: unknown): string => (e instanceof LinkError ? TROUBLE[e.trouble] + (e.message && e.trouble !== 'key' ? `\n对方说：${e.message}` : '') : '出了意外的错，再试一次。');

const chosen = (): Pick<Model, 'id' | 'most'> | null => {
  if (!$('byname').hidden) return named.value.trim() ? { id: named.value.trim() } : null;
  return models.find((m) => m.id === pick.value) ?? null;
};
function remember(): void {
  const m = chosen();
  had = { url: url.value, key: key.value, model: m?.id ?? had.model, most: m ? m.most : had.most };
  keepLink(LINK, had, save.checked);
  $<HTMLButtonElement>('go').disabled = !m;
}
function listModels(): void {
  const want = pick.value || had.model;
  const some = models.filter((m) => (m.name + m.id).toLowerCase().includes(sift.value.trim().toLowerCase()));
  const part = (label: string, of: Model[]): HTMLElement[] => {
    if (!of.length) return [];
    const g = document.createElement('optgroup');
    g.label = label;
    g.append(...of.map((m) => new Option(m.name === m.id ? m.id : `${m.name}（${m.id}）`, m.id)));
    return [g];
  };
  pick.replaceChildren(new Option(some.length ? '选一个模型' : '没有找到', ''), ...part('能写文字的', some.filter((m) => m.writes)), ...part('可能写不了的', some.filter((m) => !m.writes)));
  pick.value = some.some((m) => m.id === want) ? want : '';
}
async function find(): Promise<void> {
  look?.abort();
  const mine = look = new AbortController();
  said('linked', '正在取模型列表…');
  $('byname').hidden = $('bylist').hidden = true;
  try {
    const got = await findModels({ url: url.value, key: key.value }, mine.signal);
    if (mine.signal.aborted) return;
    url.value = got.url;
    models = got.models;
    sift.value = '';
    sift.hidden = models.length < 15;
    listModels();
    $('bylist').hidden = false;
    said('linked', models.length ? `连上了，有 ${models.length} 个模型可选。` : '连上了，但是里面还没有模型。');
  } catch (e) {
    if (mine.signal.aborted) return;
    models = [];
    said('linked', explain(e), true);
    if (e instanceof LinkError && e.trouble === 'missing') $('byname').hidden = false;
  }
  remember();
}

$('places').append(...PLACES.map((p) => press(p.name === 'Ollama' ? 'Ollama（自己电脑）' : p.name, () => {
  if (url.value !== p.url) key.value = '';
  url.value = p.url;
  forget();
  key.focus();
}, 'plain')));
/** Another address or key: what was found before does not count any more. */
function forget(): void {
  look?.abort();
  models = [];
  $('byname').hidden = $('bylist').hidden = true;
  said('linked', '');
  $<HTMLButtonElement>('go').disabled = true;
}
// A key that was kept for one address must not be sent to another.
url.addEventListener('input', () => { if (had.key && key.value === had.key) key.value = ''; forget(); });
key.addEventListener('input', forget);
save.addEventListener('change', remember);
pick.addEventListener('change', remember);
named.addEventListener('input', remember);
sift.addEventListener('input', () => { listModels(); remember(); });
$('link').addEventListener('submit', (e) => { e.preventDefault(); void find(); });

// ---- levels -------------------------------------------------------------------------

const shelf = new Shelf<Level>('level-works', LEVEL);
let shown: Level = shelf.works[0]?.made ?? SAMPLE;
let from: Level | null = null;
let work: AbortController | null = null;

const light = (hex: string): number => [1, 3, 5].reduce((s, i, n) => s + parseInt(hex.slice(i, i + 2), 16) * [0.299, 0.587, 0.114][n], 0);
/** The level as a piece of web page, `cell` pixels across and `row` pixels down for each letter. */
function build(l: Level, cell: number, into: HTMLElement, row = cell): void {
  into.style.cssText = `background:${l.sky};height:${l.map.length * row}px;width:${WIDE * cell}px;font-size:${cell * 0.5}px`;
  into.replaceChildren(...ledges(l.map).map((b) => {
    // Buttons, because the engine takes a heading to be only as wide as its text.
    const e = el('button', b.sign < 0 ? '' : l.signs[b.sign]);
    e.tabIndex = -1;
    if (b.sign < 0) e.ariaLabel = '落脚的地方';
    const back = b.sign < 0 ? l.ledge : light(l.sky) < 128 ? '#fff6df' : '#26213c';
    e.style.cssText = `left:${b.x * cell}px;top:${b.y * row}px;width:${b.w * cell}px;height:${row * (b.sign < 0 ? 0.5 : 1)}px;background:${back};color:${light(back) < 128 ? '#fff' : '#1c1830'}`;
    return e;
  }));
}
function show(l: Level): void {
  shown = l;
  $('title').textContent = l.title;
  $('story').textContent = l.story;
  build(l, $('frame').clientWidth / WIDE, $('small'));
}
function play(l: Level): void {
  const at = scrollY;
  $('maker').hidden = true;
  $('field').hidden = false;
  document.body.style.background = l.sky;
  // Narrow screens keep the height: ledges get too thin to stand on otherwise.
  build(l, Math.min(48, innerWidth / WIDE), $('field'), 48);
  // The bottom of the page is the ground, so a level lower than the window stands at its bottom.
  $('field').style.marginTop = `${Math.max(0, innerHeight - $('field').offsetHeight)}px`;
  scrollTo(0, 0);
  hop();
  // The hopper takes itself off the page when the player has had enough.
  const wait = setInterval(() => {
    if ((window as unknown as { __hop?: unknown }).__hop) return;
    clearInterval(wait);
    $('field').hidden = true;
    $('field').replaceChildren();
    $('maker').hidden = false;
    document.body.style.background = '';
    scrollTo(0, at);
  }, 100);
}
function change(l: Level | null): void {
  from = l;
  $('from').hidden = !l;
  $('from').firstElementChild!.textContent = l ? `正在改“${l.title}”` : '';
  $('go').textContent = l ? '让 AI 改' : '让 AI 做一关';
  if (l) $('wish').focus();
}
function drawShelf(): void {
  $('works').replaceChildren(...shelf.works.map((w) => {
    const row = el('li');
    row.append(el('b', w.made.title), el('span', w.wish), press('看看', () => { show(w.made); $('frame').scrollIntoView({ block: 'nearest' }); }, 'plain'), press('删掉', () => { shelf.drop(w.id); drawShelf(); }, 'plain'));
    return row;
  }));
  $('shelf').hidden = !shelf.works.length;
}

$('ask').addEventListener('submit', async (e) => {
  e.preventDefault();
  const wish = $<HTMLTextAreaElement>('wish').value.trim(), model = chosen();
  if (!wish || !model || work) return;
  work = new AbortController();
  const ask: Ask = connect({ url: url.value, key: key.value }, model);
  $<HTMLButtonElement>('go').disabled = true;
  $('stop').hidden = false;
  try {
    const { made } = await make(ask, LEVEL, {
      wish, language: '简体中文', from: from ?? undefined, signal: work.signal,
      onProgress: (s) => said('made', s.at === 'wrong' ? '有地方跳不到或者格式不对，让 AI 重写…' : `${s.go > 1 ? `第 ${s.go} 次，` : ''}${s.text ? `AI 正在写，已经 ${s.text.length} 个字` : '等 AI 开始写…'}`),
    });
    shelf.add(wish, made);
    drawShelf();
    show(made);
    change(null);
    said('made', '做好了，可以开玩。');
  } catch (err) {
    if (work.signal.aborted) said('made', '');
    else said('made', err instanceof MakeError ? `AI 试了三次都没做对，换个说法，或者换个模型。\n最后一次的问题：${err.wrong[0]}` : explain(err), true);
  }
  work = null;
  $('stop').hidden = true;
  $<HTMLButtonElement>('go').disabled = !chosen();
});
$('stop').addEventListener('click', () => work?.abort());
$('new').addEventListener('click', () => change(null));
$('play').addEventListener('click', () => play(shown));
$('change').addEventListener('click', () => change(shown));
addEventListener('resize', () => { if (!$('maker').hidden) show(shown); });

url.value = had.url;
key.value = had.key;
save.checked = !!had.key;
drawShelf();
show(shown);
change(null);
$<HTMLButtonElement>('go').disabled = true;
