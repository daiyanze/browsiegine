// How fast the engine draws on the device that opened it, and whether it gets slower as that gets warm. No page leads
// here; it is for a person with a real phone, at /speed.html beside `check.html`. One round goes through all scenes and
// takes about 45 seconds, and rounds go on for ten minutes, so that each scene is compared with itself.
//
// There are two kinds of scenes. A `burst` draws as fast as it can and waits until the graphics card is really done,
// which says what one picture costs. A `play` draws one picture for each the screen shows, as a game does, and says how
// many came late. `?minutes=0.1&secs=0.3` makes everything short, for a machine that only tries whether it runs.
import { fillWindow, keepText, keptText } from '../../src';
import { Blocks, Shapes, Stage } from '../../src/solid';
import { openWebGPU } from '../../src/solid/webgpu';

const asked = new URLSearchParams(location.search), zh = /^zh/i.test(navigator.language);
const SECS = Number(asked.get('secs')) || 3, MINUTES = Number(asked.get('minutes')) || 10;
const q = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const t = (en: string, cn: string) => (zh ? cn : en);
const frame = () => new Promise<number>(requestAnimationFrame);
const wait = (ms: number) => new Promise<void>((f) => setTimeout(f, ms));
/** The value below which this share of them lies. */
const at = (a: number[], share: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * share))] ?? 0;
const middle = (a: number[]) => at(a, 0.5);
document.documentElement.lang = zh ? 'zh-CN' : 'en';

// ---- what is drawn ----
const canvases: HTMLCanvasElement[] = [];
const newCanvas = () => { const c = document.createElement('canvas'); c.style.visibility = 'hidden'; canvases.push(c); return q('#stages').appendChild(c); };
const show = (c: HTMLCanvasElement) => { for (const o of canvases) o.style.visibility = o === c ? '' : 'hidden'; };

/** A flat game as those of browsiege are: the whole canvas is covered about four times, and some 300 small things stand on it. */
function flat() {
  const c = newCanvas(), g = c.getContext('2d')!, k = fillWindow(c), { width: w, height: h } = c;
  const picture = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => { const p = document.createElement('canvas'); p.width = w; p.height = h; draw(p.getContext('2d')!); return p; };
  const land = picture(w, h, (g) => { for (let y = 0; y < h; y += 40) for (let x = 0; x < w; x += 40) { g.fillStyle = (x / 40 + y / 40) % 2 ? '#4c5f9e' : '#5b70b5'; g.fillRect(x, y, 40, 40); } });
  const mist = picture(w, h, (g) => { for (let i = 0; i < 60; i++) { g.fillStyle = `hsla(${i * 37} 60% 70% / .25)`; g.fillRect((i * 397) % w, (i * 211) % h, w / 5, h / 7); } });
  const ones = Array.from({ length: 8 }, (_, i) => picture(48, 48, (g) => { g.fillStyle = `hsl(${i * 45} 80% 60%)`; g.beginPath(); g.arc(24, 24, 20, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillRect(14, 16, 8, 8); g.fillRect(27, 16, 8, 8); }));
  const some = (n: number, time: number, size: number) => { for (let i = 0; i < n; i++) g.drawImage(ones[i % 8], (Math.sin(i * 12.9 + time) * 0.5 + 0.5) * (w - size), (Math.sin(i * 78.2 + time * 0.7) * 0.5 + 0.5) * (h - size), size, size); };
  return {
    canvas: c,
    game(time: number) {
      g.fillStyle = '#131a33'; g.fillRect(0, 0, w, h);
      g.drawImage(land, 0, 0); g.drawImage(mist, 0, 0);
      some(280, time, 24 * k);
      g.font = `600 ${12 * k}px system-ui`; g.fillStyle = '#fff';
      for (let i = 0; i < 20; i++) g.fillText(`${i} ${Math.floor(time * 10) % 100}`, (i % 5) * w / 5, h / 2 + Math.floor(i / 5) * 20 * k);
      g.fillStyle = '#131a3322'; g.fillRect(0, 0, w, h);
    },
    /** The whole canvas, ten times. */
    cover(time: number) { for (let i = 0; i < 10; i++) g.drawImage(mist, Math.sin(time + i), 0); },
    small(time: number) { g.fillStyle = '#131a33'; g.fillRect(0, 0, w, h); some(1000, time, 8 * k); },
  };
}

/** A town with shadows, and boxes that move. The same for both ways to draw. */
function town(canvas: HTMLCanvasElement, stage: Stage) {
  stage.light({ sky: '#dfe7ff', ground: '#4c5f9e', soft: 1.6, sun: '#fff4d6', hard: 2.4, from: [-12, 20, 9], over: [0, 0], reach: 34 });
  stage.air('#8fa3d9', ['#8fa3d9', 30, 90]);
  const houses = new Shapes(stage, null), grey = '#5b70b5';
  houses.box(-40, -0.5, -40, 80, 0.5, 80, grey, grey, null, grey, '#7386c4');
  for (let i = 0; i < 196; i++) {
    const x = (i % 14) * 5 - 34, z = Math.floor(i / 14) * 5 - 34, c = ['#ff7aa8', '#ffd23d', '#8fe388', '#e8ecff'][(i * 7) % 4];
    houses.box(x, 0, z, 3, 2 + ((i * 13) % 7), 3, c, c, c, c, '#fff');
  }
  houses.weld();
  const boxes = new Blocks(stage, 5000);
  const crowd = (n: number, time: number) => {
    boxes.begin();
    for (let i = 0; i < n; i++) { const r = 2 + (i % 50) * 0.6, a = i * 2.4 + time / r; boxes.put(Math.cos(a) * r, 0.3 + Math.abs(Math.sin(time * 2 + i)), Math.sin(a) * r, 0.25, 0.25, 0.25, i % 3 ? '#ffd23d' : '#ffffff', a); }
    boxes.end();
  };
  stage.resize(innerWidth, innerHeight);
  const walk = (time: number) => { stage.look({ x: Math.sin(time * 0.2) * 14, y: 3, z: Math.cos(time * 0.2) * 14, yaw: time * 0.3, pitch: -0.1, fov: 70 }); stage.render(); };
  crowd(1, 0); stage.warm();
  return { canvas, game(time: number) { crowd(300, time); walk(time); }, many(time: number) { crowd(5000, time); walk(time); } };
}

// ---- how it is measured ----
type Draw = (time: number) => void;
/** Waits until everything drawn on this canvas is done. */
type Done = () => unknown;
interface Scene { id: string; en: string; cn: string; canvas: HTMLCanvasElement; draw: Draw; done: Done; play?: true }
/** Milliseconds: `all` for one picture until it is done, `js` the part in which the page itself was busy. For a `play`, `late` is a share. */
interface Measured { round: number; min: number; id: string; js: number; all?: number; fps?: number; late?: number; worst?: number }

/** One dot of a canvas is read through WebGL, for which all of it has to be there. Reading it by itself could make the browser take the canvas off the graphics card. */
function reader(): (c: HTMLCanvasElement) => void {
  const gl = document.createElement('canvas').getContext('webgl2')!, dot = new Uint8Array(4);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  return (c) => {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D), 0);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot);
  };
}

/** A card that has given up never says that it is done. */
const finish = (s: Scene) => Promise.race([s.done(), wait(20000).then(() => { throw new Error('the graphics card does not answer'); })]);
let clock = 0, gone = false, stopped = false;
/** Draws in lots that take about a twentieth of a second, so that the waiting at the end of each hardly counts. */
async function burst(s: Scene): Promise<Pick<Measured, 'js' | 'all'>> {
  const all: number[] = [], js: number[] = [];
  let n = 1;
  // The card is slow until it notices that there is something to do.
  const warm = performance.now() + SECS * 250, end = warm + SECS * 750;
  while (!stopped && !gone && (performance.now() < end || !all.length)) {
    await frame();
    const from = performance.now();
    for (let i = 0; i < n; i++) s.draw(clock += 1 / 60);
    const drawn = performance.now();
    await finish(s);
    const took = performance.now() - from;
    if (from > warm || performance.now() > end) { all.push(took / n); js.push((drawn - from) / n); }
    n = Math.max(1, Math.min(200, Math.round(n * Math.min(4, 50 / Math.max(1, took)))));
  }
  return { all: middle(all), js: middle(js) };
}
/** One for each that the screen shows. `beat` is how far apart those are. */
async function play(s: Scene, beat: number): Promise<Pick<Measured, 'js' | 'fps' | 'late' | 'worst'>> {
  const gaps: number[] = [], js: number[] = [];
  for (let i = 0; i < 5; i++) { await frame(); s.draw(clock += 1 / 60); }
  let last = await frame();
  const end = last + SECS * 3000;
  while (!stopped && !gone && last < end) {
    const from = performance.now();
    s.draw(clock += 1 / 60);
    js.push(performance.now() - from);
    const now = await frame();
    gaps.push(now - last);
    last = now;
  }
  // The browser may go on asking for pictures although the card is still busy with those before.
  await finish(s);
  const behind = performance.now() - last;
  const slow = [...gaps].sort((a, b) => b - a).slice(0, Math.max(1, Math.round(gaps.length / 100)));
  return { js: middle(js), fps: 1000 * gaps.length / gaps.reduce((a, b) => a + b, behind > beat * 3 ? behind : 0), late: gaps.filter((g) => g > beat * 1.5).length / gaps.length, worst: 1000 * slow.length / slow.reduce((a, b) => a + b, 0) };
}
/** How far apart the pictures of the screen are while there is nothing to do. */
async function pace(): Promise<number> { const a: number[] = []; let last = await frame(); for (let i = 0; i < 60; i++) { const now = await frame(); a.push(now - last); last = now; } return middle(a); }

// ---- one after the other ----
let scenes: Scene[] = [], about = '';
async function build(): Promise<void> {
  const read = reader(), f = flat(), asRead = () => read(f.canvas);
  scenes = [
    { id: '2d-game', en: '2D game', cn: '2D 游戏画面', canvas: f.canvas, draw: f.game, done: asRead },
    { id: '2d-cover', en: '2D, whole screen covered 10 times', cn: '2D 整屏涂 10 遍', canvas: f.canvas, draw: f.cover, done: asRead },
    { id: '2d-small', en: '2D, 1,000 small pictures', cn: '2D 一千个小图', canvas: f.canvas, draw: f.small, done: asRead },
  ];
  const has: string[] = [];
  let walk: Scene | null = null;
  const add = (api: string, name: string, w: ReturnType<typeof town>, done: Done) => {
    has.push(name);
    scenes.push({ id: `${api}-town`, en: `3D town, ${name}`, cn: `3D 城镇，${name}`, canvas: w.canvas, draw: w.game, done });
    scenes.push({ id: `${api}-boxes`, en: `3D, 5,000 moving boxes, ${name}`, cn: `3D 五千个会动的方块，${name}`, canvas: w.canvas, draw: w.many, done });
    walk ??= { id: `${api}-play`, en: `3D at the pace of the screen, ${name}`, cn: `3D 按屏幕节奏，${name}`, canvas: w.canvas, draw: w.game, done, play: true };
  };
  try {
    const c = newCanvas(), w = town(c, new Stage(c)), gl = c.getContext('webgl2')!, dot = new Uint8Array(4), card = gl.getExtension('WEBGL_debug_renderer_info');
    about = String(gl.getParameter(card ? card.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    add('webgl', 'WebGL', w, () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot));
  } catch (e) { has.push(`no WebGL (${e})`); }
  try {
    // The engine keeps its device to itself, and only that knows when it is done.
    let device: GPUDevice | null = null;
    const adapter = (globalThis as { GPUAdapter?: { prototype: GPUAdapter } }).GPUAdapter?.prototype, real = adapter?.requestDevice;
    if (adapter && real) adapter.requestDevice = async function (this: GPUAdapter, how) { return (device = await real.call(this, how)); };
    const c = newCanvas();
    try { const stage = await openWebGPU(c); add('webgpu', 'WebGPU', town(c, stage), () => device!.queue.onSubmittedWorkDone()); } finally { if (adapter && real) adapter.requestDevice = real; }
  } catch (e) { has.push(`no WebGPU (${e})`); }
  scenes.push({ id: '2d-play', en: '2D at the pace of the screen', cn: '2D 按屏幕节奏', canvas: f.canvas, draw: f.game, done: asRead, play: true });
  if (walk) scenes.push(walk);
  about += ` | ${has.join(', ')}`;
}

interface Run { at: string; ua: string; size: number[]; about: string; hz: number; minutes: number; ended: string; all: Measured[] }
const KEPT = 'syndroo-speed';
async function run(minutes: number): Promise<void> {
  q('#begin').hidden = true; q('#bar').hidden = false;
  const say = (s: string) => { q('#say').textContent = s; };
  say(t('Getting ready…', '准备中…'));
  // A screen that goes dark would stop everything.
  let lock: { release(): Promise<void> } | null = null;
  try { lock = await navigator.wakeLock.request('screen'); } catch { /* The page asks for the screen to be kept on. */ }
  const beat = await pace();
  await build();
  const r: Run = { at: new Date().toISOString(), ua: navigator.userAgent, size: [innerWidth, innerHeight, devicePixelRatio, canvases[0].width, canvases[0].height], about, hz: Math.round(1000 / beat), minutes: 0, ended: 'done', all: [] };
  const broken = new Set<Scene>(), begun = performance.now(), past = () => (performance.now() - begun) / 60000;
  for (let round = 1; (round === 1 || past() < minutes) && broken.size < scenes.length; round++) {
    for (const s of scenes.filter((s) => !broken.has(s))) {
      if (stopped || gone) break;
      show(s.canvas);
      const left = Math.max(0, minutes - past());
      say(`${minutes > 1 ? t(`${Math.ceil(left)} min left`, `还剩约 ${Math.ceil(left)} 分钟`) : t('About a minute', '约一分钟')} · ${t(s.en, s.cn)}`);
      await wait(100);
      const min = past();
      try {
        const m = s.play ? await play(s, beat) : await burst(s);
        if (stopped || gone) break;
        r.all.push({ round, min: +min.toFixed(2), id: s.id, ...m });
      } catch (e) { r.about += ` | ${s.id} broke in round ${round}: ${e}`; broken.add(s); }
    }
    r.minutes = +past().toFixed(1);
    keepText(KEPT, JSON.stringify(r));
    if (stopped || gone) break;
  }
  if (gone) r.ended = 'left the page'; else if (stopped) r.ended = 'stopped';
  keepText(KEPT, JSON.stringify(r));
  await lock?.release().catch(() => {});
  for (const c of canvases) c.style.visibility = 'hidden';
  tell(r);
}

// ---- what came out ----
const NAMES: Record<string, [string, string]> = {
  '2d-game': ['2D game', '2D 游戏画面'], '2d-cover': ['2D, screen covered 10 times', '2D 整屏涂 10 遍'], '2d-small': ['2D, 1,000 small pictures', '2D 一千个小图'],
  'webgl-town': ['3D town, WebGL', '3D 城镇，WebGL'], 'webgl-boxes': ['3D, 5,000 boxes, WebGL', '3D 五千个方块，WebGL'], 'webgpu-town': ['3D town, WebGPU', '3D 城镇，WebGPU'], 'webgpu-boxes': ['3D, 5,000 boxes, WebGPU', '3D 五千个方块，WebGPU'],
  '2d-play': ['2D game', '2D 游戏'], 'webgl-play': ['3D town, WebGL', '3D 城镇，WebGL'], 'webgpu-play': ['3D town, WebGPU', '3D 城镇，WebGPU'],
};
/** A scene in the first two rounds and in the last two. */
function ends(r: Run, id: string) {
  const all = r.all.filter((m) => m.id === id), few = Math.min(2, Math.floor(all.length / 2)) || 1;
  const of = (a: Measured[], k: 'all' | 'js' | 'fps' | 'late' | 'worst') => a.reduce((s, m) => s + (m[k] ?? 0), 0) / a.length;
  return { rounds: all.length, first: (k: Parameters<typeof of>[1]) => of(all.slice(0, few), k), last: (k: Parameters<typeof of>[1]) => of(all.slice(-few), k) };
}
function tell(r: Run): void {
  q('#bar').hidden = true; q('#begin').hidden = true; q('#end').hidden = false;
  scrollTo(0, 0);
  const has = [...new Set(r.all.map((m) => m.id))], bursts = has.filter((id) => !id.endsWith('-play')), plays = has.filter((id) => id.endsWith('-play'));
  const lines: string[] = [], slower = bursts.map((id) => { const e = ends(r, id); return e.last('all') / e.first('all') - 1; });
  const heat = middle(slower), long = r.minutes >= 5;
  q('#verdict').textContent = !has.length ? t('Stopped before anything was measured', '还没测出结果就停了')
    : !long ? t('First numbers. Whether it slows down takes ten minutes.', '这是初步数字。会不会越来越慢，要跑满 10 分钟才知道。')
      : heat > 0.1 ? t(`After ${r.minutes} minutes it is ${Math.round(heat * 100)}% slower`, `跑了 ${r.minutes} 分钟，变慢了 ${Math.round(heat * 100)}%`)
        : t(`After ${r.minutes} minutes it is as fast as before`, `跑了 ${r.minutes} 分钟，没有明显变慢`);
  if (r.ended === 'left the page') lines.push(t('The page was left, so it ended early.', '中途离开了网页，所以提前结束。'));
  if (r.hz < 45) lines.push(t(`The screen gives only ${r.hz} pictures a second. Is low power mode on?`, `屏幕每秒只给 ${r.hz} 帧，可能开着省电模式。`));
  const [gl, gpu] = ['webgl-town', 'webgpu-town'].map((id) => (has.includes(id) ? ends(r, id).first('all') : 0));
  if (gl && gpu) lines.push(gpu < gl * 0.95 ? t(`WebGPU draws the town in ${Math.round((1 - gpu / gl) * 100)}% less time.`, `画城镇时，WebGPU 用时少 ${Math.round((1 - gpu / gl) * 100)}%。`) : gl < gpu * 0.95 ? t(`WebGL draws the town in ${Math.round((1 - gl / gpu) * 100)}% less time.`, `画城镇时，WebGL 用时少 ${Math.round((1 - gl / gpu) * 100)}%。`) : t('WebGL and WebGPU draw the town equally fast.', '画城镇时，WebGL 和 WebGPU 一样快。'));
  const ms = (v: number) => v.toFixed(v < 10 ? 2 : 1), table = (heads: string[], rows: string[][]) => {
    const el = document.createElement('table');
    for (const [i, cells] of [heads, ...rows].entries()) { const tr = el.insertRow(); for (const c of cells) { const d = document.createElement(i ? 'td' : 'th'); d.textContent = c; tr.append(d); } }
    return el;
  };
  const head = (s: string) => Object.assign(document.createElement('h2'), { textContent: s }), par = (s: string) => Object.assign(document.createElement('p'), { textContent: s });
  q('#notes').replaceChildren(...lines.map(par));
  const name = (id: string) => t(...(NAMES[id] ?? [id, id]));
  q('#tables').replaceChildren(
    head(t('Milliseconds for one picture', '画一帧要多少毫秒')),
    table(['', t('At first', '开始'), t('At the end', '最后'), t('Of it, page', '其中网页')], bursts.map((id) => { const e = ends(r, id); return [name(id), ms(e.first('all')), ms(e.last('all')), ms(e.first('js'))]; })),
    par(t('Less is better. What is not the page is mostly the graphics card.', '越少越好。除去网页自己的时间，剩下的主要是显卡。')),
    head(t('At the pace of the screen', '按屏幕节奏画')),
    table(['', t('Pictures a second', '每秒帧数'), t('Slowest 1%', '最慢的 1%'), t('Late', '迟到')], plays.flatMap((id) => { const e = ends(r, id); return (['first', 'last'] as const).slice(0, e.rounds > 1 ? 2 : 1).map((w) => [`${name(id)}${e.rounds > 1 ? `, ${w === 'first' ? t('at first', '开始') : t('at the end', '最后')}` : ''}`, e[w]('fps').toFixed(0), e[w]('worst').toFixed(0), `${(e[w]('late') * 100).toFixed(1)}%`]); })),
  );
  const round = (m: Measured) => Object.values({ ...m, js: +m.js.toFixed(2), ...(m.all === undefined ? { fps: +m.fps!.toFixed(1), late: +m.late!.toFixed(3), worst: +m.worst!.toFixed(1) } : { all: +m.all.toFixed(2) }) }).join(' ');
  const raw = [`syndroo speed ${r.at} ${r.minutes} min, ${r.ended}`, r.ua, `${r.about} | ${r.size.join(' ')} | ${r.hz} Hz`, ...lines, 'round min scene all js | js fps late worst', ...r.all.map(round)].join('\n');
  q('#raw').textContent = raw;
  q('#copy').textContent = t('Copy the result', '复制结果');
  q('#copy').onclick = async () => { try { await navigator.clipboard.writeText(raw); q('#copy').textContent = t('Copied', '已复制'); } catch { getSelection()?.selectAllChildren(q('#raw')); } };
  q('#again').textContent = t('Once more', '再测一次');
  q('#again').onclick = () => location.reload();
  document.body.dataset.done = r.ended;
}

document.addEventListener('visibilitychange', () => { if (document.hidden && !q('#bar').hidden) gone = true; });
q('#stop').textContent = t('Stop', '停下');
q('#stop').onclick = () => { stopped = true; };
q('#h').textContent = t('How fast is this device?', '这台设备有多快？');
q('#what').textContent = t('It draws 2D and 3D scenes of the engine again and again, and sees whether that gets slower as the device gets warm.', '反复画引擎的 2D 和 3D 场景，看设备发热以后会不会变慢。');
q('#how').textContent = t('Turn low power mode off, close other apps, unplug the charger, and leave this page open. The device will get warm.', '先关掉省电模式和其他应用，拔下充电线。测的时候不要离开这一页，手机会发热，这是正常的。');
q('#long').textContent = t(`Measure for ${MINUTES} minutes`, `测 ${MINUTES} 分钟`);
q('#short').textContent = t('Only about a minute', '只测约一分钟');
q('#long').onclick = () => void run(MINUTES);
q('#short').onclick = () => void run(0);
const old = keptText(KEPT);
if (old) { const b = Object.assign(document.createElement('button'), { className: 'less', textContent: t('Show the last result', '看上次的结果') }); b.onclick = () => tell(JSON.parse(old) as Run); q('#old').append(b); }
