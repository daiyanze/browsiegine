// How many can play together on a real Wi-Fi. No page leads here; it is for people with a few real phones, at /lan.html
// beside `check.html`. One opens a room and the others scan its code. Then the host goes through 4, 8, 12… players, 60
// times a second and then 30, and the largest size once more with `Match` itself to decide, with the same `Room` and `Match` that games use. There are never enough phones, so each
// guest also plays for some who are made up. Those share one antenna, which makes the result a little too good.
//
// `?meet=https://…` is the meeting service, `?meet=tabs` is for tabs of one browser. `MEET=https://… bun run docs` builds
// one in. `?secs=2&levels=2,4` makes everything short, for a machine that only tries whether it runs.
import { Loop } from '../../src';
import { LanError, Match, type MatchRoom, meet, meetTabs, qr, Room, type Why } from '../../src/lan';

declare const MEET: string;
const asked = new URLSearchParams(location.search), zh = /^zh/i.test(navigator.language);
const SECS = Number(asked.get('secs')) || 12, LEVELS = (asked.get('levels') ?? '4,8,12,16,24,32').split(',').map(Number).filter((n) => n > 1);
/** The first part of a stage does not count: everybody is still getting going. */
const WARM = Math.min(2000, SECS * 250);
/** A guest that hears nothing for so long stands still where anybody can see it. */
const STILL = 100;
const q = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const t = (en: string, cn: string) => (zh ? cn : en);
const wait = (ms: number) => new Promise<void>((f) => setTimeout(f, ms));
/** The value below which this share of them lies. */
const at = (a: number[], share: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * share))] ?? 0;
const say = (text: string) => { q('#note').textContent = text; };
document.documentElement.lang = zh ? 'zh-CN' : 'en';

const WHY: Partial<Record<Why, string>> = {
  offline: t('The meeting service does not answer.', '连不上配对服务。'),
  unknown: t('There is no room with this code.', '没有这个房间，请核对房间码。'),
  full: t('The room is full.', '房间满了。'),
  closed: t('It has begun already.', '测试已经开始了。'),
  version: t('Reload the page on both devices.', '版本不一样，请都刷新页面。'),
  blocked: t('The browser may not reach the local network. Allow it in the site settings.', '浏览器不允许访问本地网络，请在网站设置里打开。'),
  hostblocked: t("The host's browser may not reach the local network.", '房主的浏览器不允许访问本地网络，请房主在网站设置里打开。'),
  unreachable: t('Cannot reach the host. Be on the same Wi-Fi, without a VPN.', '连不到房主。请确认连的是同一个 Wi-Fi，没有开 VPN。'),
  unsupported: t('This browser cannot connect to others.', '这个浏览器不支持联机。'),
};
const trouble = (e: unknown) => say(e instanceof LanError ? WHY[e.why] ?? e.message : String(e));

// ---- who is who ----
const ua = navigator.userAgent;
const kind = `${/iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'PC'} ${/Firefox|FxiOS/.test(ua) ? 'FF' : /Chrome|CriOS/.test(ua) ? 'Chr' : 'Saf'}`;
const tag = Math.random().toString(36).slice(2, 5).padEnd(3, '0');
/** Who is made up has a name that begins with this, and then the tag of the device it is on. */
const EXTRA = '+';
const name = `${kind} ${tag}`;
const isExtra = (s: { name: string }) => s.name.startsWith(EXTRA);

// ---- what is played ----
interface One { id: number; x: number; y: number; a: number; hp: number }
/** `c` is the clock of the host when it made this. It glides like everything that moves, so the picture says how old it is. */
interface State { n: number; c: number; all: One[] }
interface Act { x: number; y: number; fire: boolean }
/** One size of the test: who plays, and how many steps lie between two messages. With `auto` the match sends less by itself when it is crowded. */
interface Stage { round: number; ids: number[]; every: number; auto?: boolean }
/** What one device or one who is made up saw in it, in milliseconds. `lost` is a share. The host sends `fps`, `slow`, `busy` and `less` alone; `less` is for which share of the time everybody sent less. */
interface Seen { id: number; name: string; extra: boolean; rtt?: number; rttBad?: number; age?: number; ageBad?: number; lost?: number; still?: number; gap?: number; fps?: number; slow?: number; busy?: number; less?: number; away?: boolean }
interface Done { players: number; every: number; auto?: boolean; seen: Seen[] }
interface Result { at: string; net: string; secs: number; wanted: number; stages: Done[]; ended: string }

let away = false;
document.addEventListener('visibilitychange', () => { if (document.hidden) away = true; });

/** One player in one stage, on whatever device. Counts what comes in, and leaves out what this stage is without. */
class Player implements MatchRoom {
  private match: Match<State, Act>;
  private came: number[] = [];
  /** The newest state before those that count. */
  private first = -1;
  private trips: { trip: number; off: number }[] = [];
  private ages: [number, number][] = [];
  private frames: number[] = [];
  private work: number[] = [];
  private sends = 0;
  /** Steps that count, those of them in which less was sent, and the states that should have come. */
  private all = 0;
  private less = 0;
  private due = 0;
  private from = performance.now() + WARM;
  private state: State;
  private stop: () => void;

  constructor(private room: Room, private stage: Stage) {
    this.state = { n: 0, c: 0, all: stage.ids.map((id) => ({ id, x: 100 + id * 25, y: 300, a: 0, hp: 100 })) };
    const turn = room.me * 1.7;
    this.match = new Match<State, Act>(this, {
      read: () => { const k = this.steps++; return { x: +Math.sin(k / 40 + turn).toFixed(3), y: +Math.cos(k / 55 + turn).toFixed(3), fire: k % 20 < 3 }; },
      step: (acts) => {
        this.state.n++;
        this.state.c = performance.now();
        for (const p of this.state.all) { const i = acts[p.id]; if (!i) continue; p.x = Math.max(0, Math.min(1000, p.x + i.x * 4)); p.y = Math.max(0, Math.min(600, p.y + i.y * 4)); p.a = Math.atan2(i.y, i.x); if (i.fire) p.hp = p.hp > 1 ? p.hp - 1 : 100; }
      },
      save: () => this.state,
      glide: ['x', 'y', 'c'], turn: ['a'], late: true, every: stage.every, crowd: stage.auto ? {} : false,
    }, stage.round);
    this.stop = room.on('said', (from, m) => {
      const now = performance.now();
      if (typeof m?.ping === 'number' && room.host) room.say({ pong: m.ping, c: now }, { to: from, fast: true });
      else if (typeof m?.pong === 'number' && now > this.from) { const trip = now - m.pong; this.trips.push({ trip, off: m.c - (m.pong + trip / 2) }); }
    });
  }
  private steps = 0;

  // What `Match` wants of a room. Only those who are in this stage are there.
  get me() { return this.room.me; }
  get lead() { return this.room.lead; }
  get host() { return this.room.host; }
  get closed() { return this.room.closed; }
  get seats() { return this.room.seats.filter((s) => this.stage.ids.includes(s.id)); }
  lock() { return this.room.lock(); }
  send(to: number, note: any, fast?: boolean): void {
    // Every input repeats the last ones, so a guest may keep some back and nothing gets lost.
    if (!this.host && note.k === 'do' && this.sends++ % this.stage.every) return;
    this.room.send(to, note, fast);
  }
  attend(fn: Parameters<MatchRoom['attend']>[0], swap?: Parameters<MatchRoom['attend']>[1], how?: Parameters<MatchRoom['attend']>[2]): void {
    this.room.attend(fn && ((from, note) => {
      if (note instanceof ArrayBuffer) { const now = performance.now(); if (now > this.from) { if (!this.came.length) this.first = this.newest; this.came.push(now); } }
      fn(from, note);
    }), swap, how);
  }
  /** The number of the newest state. */
  private get newest(): number { return (this.match as unknown as { newest: number }).newest; }

  step(): void {
    const a = performance.now();
    this.match.step();
    if (a > this.from) { this.work.push(performance.now() - a); this.all++; if (this.match.slowed) this.less++; this.due += this.match.slowed ? 0.5 : 1; }
    if (!this.host && this.steps % 12 === 0) this.room.say({ ping: performance.now() }, { to: this.room.lead, fast: true });
  }
  picture(between: number): State | null {
    const s = this.match.state(between), now = performance.now();
    if (now > this.from) { this.frames.push(now); if (s && !this.host) this.ages.push([now, s.c]); }
    return s;
  }
  /** From its own seat, which is how the host knows who it was. */
  tell(seen: Seen): void { this.room.say({ seen }, { to: this.room.lead }); }
  end(): Seen {
    const last = this.newest, n = this.came.length, end = performance.now();
    this.match.end();
    this.stop();
    const own = { id: this.me, name: this.room.seats.find((s) => s.id === this.me)?.name ?? '', extra: false, away };
    const gaps = this.frames.slice(1).map((f, i) => f - this.frames[i]);
    const pace = { fps: gaps.length ? 1000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length) : 0, slow: at(gaps, 0.99) };
    if (this.host) return { ...own, ...pace, busy: at(this.work, 0.95), less: this.less / Math.max(1, this.all) };
    // What went there and back fastest says best how far the two clocks are apart.
    const off = [...this.trips].sort((a, b) => a.trip - b.trip)[0]?.off, trips = this.trips.map((p) => p.trip);
    const holes = [...this.came, end].map((c, i) => c - (this.came[i - 1] ?? this.from));
    const ages = off === undefined ? [] : this.ages.map(([now, c]) => now + off - c);
    const seen: Seen = { ...own, lost: n ? Math.max(0, 1 - n / Math.max(1, this.stage.auto ? this.due : (last - this.first) / this.stage.every)) : 1, still: holes.filter((h) => h > STILL).length, gap: Math.max(...holes) };
    if (trips.length) Object.assign(seen, { rtt: at(trips, 0.5), rttBad: at(trips, 0.95) });
    if (ages.length) Object.assign(seen, pace, { age: at(ages, 0.5), ageBad: at(ages, 0.95) });
    return seen;
  }
}

// ---- in the room ----
const where = asked.get('meet') ?? MEET;
const about = { game: 'lan-speed', version: 2, seats: Math.max(32, ...LEVELS), meet: where === 'tabs' ? meetTabs() : meet(where || location.origin) };
/** The own seat first, then those who are made up here. */
const rooms: Room[] = [];
let players: Player[] = [];
let over = false;
const field = q<HTMLCanvasElement>('#field'), pen = field.getContext('2d')!;
const loop = new Loop((dt) => {
  loop.steps(dt, () => { for (const p of players) p.step(); });
  const s = players[0]?.picture(loop.between);
  if (!s) return;
  pen.clearRect(0, 0, 1000, 600);
  for (const p of s.all) { pen.fillStyle = `hsl(${p.id * 67} 80% 65%)`; pen.beginPath(); pen.arc(p.x, p.y, 16, 0, 7); pen.fill(); }
});
field.width = 1000; field.height = 600;
const show = (id: string) => { for (const m of ['begin', 'room', 'run', 'end']) q(`#${m}`).hidden = m !== id; };
const start = (g: Stage) => { away = document.hidden; players = rooms.filter((r) => g.ids.includes(r.me)).map((r) => new Player(r, g)); loop.reset(); loop.rest(); };
function told({ ids: { length: n }, every, auto }: Stage) { show('run'); q('#now').textContent = auto ? t(`${n} players, less often when it is crowded`, `${n} 人，挤的时候自动少发`) : t(`${n} players, ${60 / every} times a second`, `${n} 人，每秒 ${60 / every} 次`); }

async function enter(room: Room): Promise<void> {
  rooms.push(room);
  say('');
  show('room');
  q('#code').textContent = room.code;
  q('#host').hidden = q('#invite').hidden = !room.host;
  q('#title').textContent = room.host ? t('Let the others in', '让其他手机进来') : t('Wait for the host to begin', '等房主开始');
  if (room.host) {
    const cells = qr(`${location.href.split('#')[0]}#${room.code}`), n = cells.length + 8;
    q('#qr').innerHTML = `<svg viewBox="0 0 ${n} ${n}" role="img" aria-label="QR"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path d="${cells.flatMap((row, y) => row.map((on, x) => (on ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('')}"/></svg>`;
  }
  const seats = () => {
    q('#who').replaceChildren(...room.seats.filter((s) => !isExtra(s)).map((s) => Object.assign(document.createElement('li'), { textContent: `${s.name}${s.id === room.me ? t(' (this one)', '（这台）') : ''}` })));
    q<HTMLButtonElement>('#go').disabled = room.seats.filter((s) => !isExtra(s)).length < 2;
  };
  room.on('seats', seats);
  seats();
  room.on('ended', () => { players = []; if (!over) { show('begin'); say(t('The connection to the host is gone.', '和房主的连接断了。')); } for (const r of rooms.splice(0)) r.leave(); });
  if (room.host) room.on('missed', (why) => trouble(new LanError(why)));
  else room.on('said', (_, m) => {
    if (m?.fill) void fill(room.code, Number(m.fill[tag]) || 0);
    else if (m?.go) { told(m.go); start(m.go); }
    else if (m?.stop) { const all = players; players = []; for (const [i, p] of all.entries()) { p.tell({ ...p.end(), extra: i > 0 }); } }
    else if (m?.result) { over = true; tell(m.result); for (const r of rooms) r.leave(); }
  });
  try { await navigator.wakeLock.request('screen'); } catch { /* The page asks for the screen to be kept on. */ }
  loop.start();
}
/** A guest brings so many more. One after the other, as the door has room for only a few at a time. */
async function fill(code: string, n: number): Promise<void> {
  show('run');
  for (let i = 0; i < n; i++) {
    q('#now').textContent = t(`Making up players: ${i + 1} of ${n}`, `正在假扮玩家：${i + 1} / ${n}`);
    try { rooms.push(await Room.join(code, { ...about, name: `${EXTRA}${tag} ${i + 1}` })); } catch { /* The test goes as far as it can. */ }
  }
  q('#now').textContent = t('Ready', '准备好了');
}

/** What the host does from here on. */
async function lead(room: Room, most: number, net: string): Promise<void> {
  const real = room.seats.filter((s) => !isExtra(s)), guests = real.filter((s) => s.id !== room.me), more = Math.max(0, most - real.length);
  const share = Object.fromEntries(guests.map((g, i) => [g.name.split(' ').at(-1), Math.floor(more / guests.length) + (i < more % guests.length ? 1 : 0)]));
  const seen = new Map<number, Seen>();
  room.on('said', (from, m) => { if (m?.seen) seen.set(from, { ...m.seen, id: from }); });
  show('run');
  room.say({ fill: share });
  for (const end = performance.now() + 15000 + more * 1500; room.seats.length < most && performance.now() < end; await wait(200)) q('#now').textContent = t(`Making up players: ${room.seats.length} of ${most} are here`, `正在假扮玩家：已到 ${room.seats.length} / ${most}`);
  await room.lock();
  const r: Result = { at: new Date().toISOString().slice(0, 16), net, secs: SECS, wanted: most, stages: [], ended: 'done' };
  // Phones that really are there come first, then the same number from each.
  const lot = (s: { name: string }) => (isExtra(s) ? Number(s.name.split(' ')[1]) : 0);
  const order = [...room.seats].sort((a, b) => lot(a) - lot(b) || a.id - b.id).map((s) => s.id);
  const sizes = [...new Set([...LEVELS.filter((n) => n > real.length && n < order.length && n < most), ...(real.length < 4 ? [real.length] : []), Math.min(order.length, most)])].sort((a, b) => a - b);
  away = false;
  let round = 0;
  const plan: [every: number, n: number, auto: boolean][] = [...[1, 2].flatMap((every) => sizes.map((n) => [every, n, false] as [number, number, boolean])), [1, sizes.at(-1)!, true]];
  for (const [every, n, auto] of plan) {
    if (away) break;
    const g: Stage = { round: ++round, ids: order.slice(0, n), every, auto };
    told(g);
    room.say({ go: g });
    seen.clear();
    start(g);
    await wait(SECS * 1000);
    const [own] = players.map((p) => p.end());
    players = [];
    room.say({ stop: true });
    const here = () => g.ids.filter((id) => id !== room.me && room.seats.some((s) => s.id === id));
    for (const end = performance.now() + 5000; here().some((id) => !seen.has(id)) && performance.now() < end; ) await wait(50);
    r.stages.push({ players: n, every, auto, seen: [own, ...seen.values()] });
    // Whoever dropped out is not coming back, and the later sizes would not be what they say.
    if (here().length < n - 1) { r.ended = `somebody dropped out with ${n} players`; break; }
  }
  if (away) r.ended = 'the host left the page';
  over = true;
  room.say({ result: r });
  tell(r);
  // It still has to get there.
  await wait(1000);
  room.leave();
}

// ---- what came out ----
/** The worst that any real guest saw. */
function worst(d: Done) {
  const real = d.seen.filter((s) => s.age !== undefined), most = (k: 'age' | 'ageBad' | 'rtt' | 'rttBad' | 'lost' | 'still') => Math.max(0, ...d.seen.map((s) => s[k] ?? 0));
  return { heard: real.length > 0, age: most('age'), ageBad: most('ageBad'), rtt: most('rtt'), rttBad: most('rttBad'), own: Math.max(0, ...real.map((s) => s.age! - (s.rtt ?? 0) / 2)), lost: most('lost'), still: most('still'), away: d.seen.some((s) => s.away) };
}
/** The way itself apart, a picture is at most a frame late on a screen of 60, whenever the two devices happen to draw. A full Wi-Fi shows in the way. */
const good = (d: Done, secs: number) => { const w = worst(d); return w.heard && !w.away && w.own < 20 && w.rttBad < 50 && w.lost < 0.02 && w.still <= Math.ceil(secs / 10); };
function tell(r: Result): void {
  loop.stop();
  show('end');
  scrollTo(0, 0);
  let best = 0;
  for (const d of r.stages.filter((d) => d.every === 1 && !d.auto)) { if (!good(d, r.secs)) break; best = d.players; }
  q('#verdict').textContent = best ? t(`Good for ${best} players`, `${best} 人以内都流畅`) : t('Not smooth with any number of players', '这次没有一档是流畅的');
  const lines = [t('Smooth means, on every device: without the time on the way the picture is less than 20 ms late, 95% of messages go there and back in 50 ms, under 2% is lost, and it stops for 0.1 s at most once in ten seconds.', '流畅的标准，每台设备都要做到：扣掉路上的时间，画面晚不到 20 毫秒；95% 的消息在 50 毫秒内往返；丢失少于 2%；每 10 秒最多停顿一次（0.1 秒以上）。'),
    t('Players who are made up share the antenna of a phone, so with as many real phones it is a little worse.', '假扮的玩家共用一台手机的天线，换成同样多的真手机会差一些。')];
  if (r.ended !== 'done') lines.unshift(t(`It ended early: ${r.ended}.`, `提前结束：${r.ended}。`));
  if (r.stages.some((d) => worst(d).away)) lines.unshift(t('Somebody left the page, so some of it does not count.', '有人中途切走了网页，那几档不算数。'));
  if (r.stages.some((d) => d.seen.some((s) => s.fps !== undefined && s.fps < 45))) lines.unshift(t('A device shows fewer than 45 pictures a second. Is low power mode on? That alone makes pictures late.', '有设备每秒不到 45 帧，可能开着省电模式。单是这一点就会让画面变晚。'));
  const table = (heads: string[], rows: [string[], boolean?][]) => {
    const el = document.createElement('table'), box = Object.assign(document.createElement('div'), { className: 'wide' });
    for (const [i, [cells, ok]] of [[heads] as [string[], boolean?], ...rows].entries()) { const tr = el.insertRow(); if (ok) tr.className = 'good'; for (const c of cells) { const d = document.createElement(i ? 'td' : 'th'); d.textContent = c; tr.append(d); } }
    box.append(el);
    return box;
  };
  const head = (s: string) => Object.assign(document.createElement('h2'), { textContent: s }), par = (s: string) => Object.assign(document.createElement('p'), { textContent: s });
  const ms = (v?: number) => (v === undefined ? '–' : v.toFixed(0)), share = (v?: number) => (v === undefined ? '–' : `${(v * 100).toFixed(1)}%`);
  q('#notes').replaceChildren(...lines.map(par));
  const last = r.stages.at(-1);
  q('#tables').replaceChildren(...[1, 2, 0].flatMap((every) => {
    const some = r.stages.filter((d) => (d.auto ? 0 : d.every) === every), less = some[0]?.seen.find((s) => s.less !== undefined)?.less;
    return some.length ? [head(every ? t(`${60 / every} times a second`, `每秒 ${60 / every} 次`) : t(`Less often when crowded: ${share(less)} of the time`, `挤的时候自动少发：占 ${share(less)} 的时间`)), table([t('Players', '人数'), t('Picture late, ms', '画面晚（毫秒）'), t('Worst 5%', '最差 5%'), t('There and back', '往返'), t('Worst 5%', '最差 5%'), t('Lost', '丢失'), t('Stops', '停顿')], some.map((d) => { const w = worst(d); return [[String(d.players), w.heard ? ms(w.age) : '–', w.heard ? ms(w.ageBad) : '–', ms(w.rtt), ms(w.rttBad), share(w.lost), String(w.still)], good(d, r.secs)]; }))] : [];
  }), ...(last ? [head(t('Each device, last size', '每台设备，最后一档')), table([t('Device', '设备'), t('Picture late', '画面晚'), t('Lost', '丢失'), t('Pictures a second', '每秒帧数')], last.seen.filter((s) => !s.extra).map((s) => [[`${s.name}${s.busy === undefined ? '' : t(' (host)', '（房主）')}`, ms(s.age), share(s.lost), ms(s.fps)]]))] : []));
  const n = (v?: number) => (v === undefined ? '-' : +v.toFixed(v < 1 ? 3 : 1));
  const raw = [`syndroo lan ${r.at} | ${r.net} | ${r.secs} s each | ${r.wanted} wanted, ${r.ended}`, 'players hz device rtt rtt95 late late95 lost stops longest fps frame99 hostwork95 less',
    ...r.stages.flatMap((d) => d.seen.map((s) => [d.players, d.auto ? 'auto' : 60 / d.every, s.name.replace(/ /g, '_') + (s.away ? '_AWAY' : ''), n(s.rtt), n(s.rttBad), n(s.age), n(s.ageBad), n(s.lost), n(s.still), n(s.gap), n(s.fps), n(s.slow), n(s.busy), n(s.less)].join(' ')))].join('\n');
  q('#raw').textContent = raw;
  q('#copy').textContent = t('Copy the result', '复制结果');
  q('#copy').onclick = async () => { try { await navigator.clipboard.writeText(raw); q('#copy').textContent = t('Copied', '已复制'); } catch { getSelection()?.selectAllChildren(q('#raw')); } };
  q('#again').textContent = t('Once more', '再测一次');
  q('#again').onclick = () => { location.hash = ''; location.reload(); };
  document.body.dataset.done = '1';
}

// ---- the first page ----
q('#h').textContent = t('How many can play on this Wi-Fi?', '这个 Wi-Fi 能几个人一起玩？');
q('#what').textContent = t('Two or more devices on one Wi-Fi. One opens a room, the others scan its code. Phones also play for made up players, so two are enough to begin.', '两台以上设备连同一个 Wi-Fi。一台开房间，其他扫码进来。手机会顺便假扮其他玩家，所以两台就能测。');
q('#open').textContent = t('Open a room', '开房间');
q('#enter').textContent = t('Join', '加入');
q('#typed').setAttribute('aria-label', t('Room code', '房间码'));
q('#scan').textContent = t('Others scan this, or type the code:', '其他手机扫码，或输入房间码：');
q('#lmost').textContent = t('Up to how many players', '最多测到几个人');
q('#lnet').textContent = t('This Wi-Fi is', '现在的 Wi-Fi 是');
q('#stay').textContent = t('Keep this page open and the screen on, on every device.', '每台设备都别切走网页，别锁屏。');
q('#go').textContent = t('Begin', '开始测试');
q('#most').replaceChildren(...LEVELS.map((n) => new Option(String(n), String(n), n === 16, n === 16)));
q('#net').replaceChildren(...[['not said', t('I do not know', '不知道')], ['5 GHz', '5GHz'], ['2.4 GHz', '2.4GHz'], ['5 GHz, host on a cable', t('5GHz, host on a cable', '5GHz，房主接网线')], ['hotspot', t('The hotspot of a phone', '手机热点')]].map(([v, s]) => new Option(s, v)));
async function busy(what: () => Promise<Room>): Promise<void> {
  const all = document.querySelectorAll<HTMLButtonElement>('#begin button');
  say(t('Connecting…', '正在连接……'));
  for (const b of all) b.disabled = true;
  try { await enter(await what()); } catch (e) { trouble(e); } finally { for (const b of all) b.disabled = false; }
}
const join = (code: string) => busy(() => Room.join(code, { ...about, name }));
q('#open').onclick = () => void busy(() => Room.open({ ...about, name }));
q('#join').onsubmit = (e) => { e.preventDefault(); void join(q<HTMLInputElement>('#typed').value); };
q('#go').onclick = () => void lead(rooms[0], Number(q<HTMLSelectElement>('#most').value), q<HTMLSelectElement>('#net').value);
if (location.hash.length > 1) void join(location.hash.slice(1));
