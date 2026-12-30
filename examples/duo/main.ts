// A small game for up to four on one Wi-Fi: who gets ten stars first. It shows all that a game has to
// do for that: open or join a room, wait for the others, and hand its rules to a match.
import { Bits, fillWindow, Keys, Loop, star, Synth, Thumbs } from '../../src';
import { LanError, Match, meet, meetTabs, qr, Room, type Why } from '../../src/lan';
import { type Act, type Event, GOAL, H, Sim, type State, W } from './rules';

const zh = navigator.language.startsWith('zh');
const T = (a: string, b: string) => (zh ? a : b);
const WHY: Record<Why, string> = {
  solo: '', // Comes with its own words.
  unsupported: T('这个浏览器不支持联机。', 'This browser cannot play with others.'),
  offline: T('连不上配对服务，请检查网络后重试。', 'The meeting service does not answer. Check the connection and try again.'),
  unknown: T('没有这个房间，请核对房间码。', 'There is no room with this code.'),
  full: T('房间满了。', 'The room is full.'),
  closed: T('这一局已经开始了。', 'The round has begun.'),
  game: T('这是另一个游戏的房间。', 'That room plays another game.'),
  version: T('你们的版本不一样，请都刷新页面。', 'You have different versions. Reload the page on both devices.'),
  blocked: T('浏览器不允许访问本地网络，请在地址栏左边的网站设置里打开。', 'The browser may not reach the local network. Allow it in the site settings beside the address.'),
  hostblocked: T('房主的浏览器不允许访问本地网络，请房主在地址栏左边的网站设置里打开。', 'The host\'s browser may not reach the local network. The host can allow it in the site settings beside the address.'),
  unreachable: T('连不到对方。请确认连的是同一个 Wi-Fi，没有开 VPN。公共 Wi-Fi 常常不让设备互相连接。', 'Cannot reach the other device. Be on the same Wi-Fi without a VPN. Public Wi-Fi often keeps devices apart.'),
};
const COLORS = ['#ff6b57', '#3aa0ff', '#37b679', '#b678ff'];
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
document.documentElement.lang = zh ? 'zh-CN' : 'en';
for (const el of document.querySelectorAll<HTMLElement>('[data-en]')) if (!zh) el.textContent = el.dataset.en!;

// `?meet=tabs` needs no service, for two tabs of one browser. `?meet=https://…` asks another one.
const where = new URLSearchParams(location.search).get('meet') ?? location.origin;
const about = { game: 'duo', version: 1, seats: 4, meet: where === 'tabs' ? meetTabs() : meet(where) };

const show = (name: 'start' | 'lobby' | 'play') => { document.body.dataset.at = name; };
const say = (text: string) => { $('note').textContent = text; };
const trouble = (e: unknown) => { say(e instanceof LanError ? WHY[e.why] || e.message : String(e)); };

let room: Room | null = null;
let match: Match<State, Act> | null = null;
let sim: Sim | null = null;
let round = 0;
const color = (id: number) => COLORS[id % COLORS.length];
const nameOf = (id: number) => (id === room?.me ? T('你', 'You') : T(`玩家 ${id + 1}`, `Player ${id + 1}`));

// ---- the lobby ----
function enter(r: Room): void {
  room = r;
  say('');
  const seats = () => {
    $('seats').replaceChildren(...r.seats.map((s) => { const li = document.createElement('li'); li.style.setProperty('--c', color(s.id)); li.textContent = nameOf(s.id) + (s.id === 0 ? T('（房主）', ' (host)') : '') + (s.away ? T('，暂时离开', ', away') : ''); return li; }));
    $<HTMLButtonElement>('begin').disabled = r.seats.length < 2;
  };
  r.on('seats', seats);
  seats();
  r.on('said', (from, m) => { if (from === 0 && m?.begin) begin(m.begin); });
  r.on('ended', (how) => { quit(); say(how === 'left' ? T('房主离开了，这一局结束。', 'The host left. The round is over.') : T('和房主的连接断了。', 'The connection to the host broke.')); });
  r.on('missed', (why) => say(why === 'blocked' ? WHY.blocked : T('有人想进来，但没连上。', 'Somebody tried to come in but could not connect.')));
  r.on('door', (open) => say(open ? '' : T('配对服务断开了，正在重连。已经进来的人不受影响。', 'Lost the meeting service, trying again. Whoever is in stays in.')));
  $('code').textContent = r.code;
  $('begin').hidden = !r.host;
  $('wait').hidden = r.host;
  $('invite').hidden = !r.host;
  if (r.host) picture(`${location.href.split('#')[0]}#${r.code}`);
  show('lobby');
}
function picture(link: string): void {
  const cells = qr(link);
  const n = cells.length + 8;
  const path = cells.flatMap((row, y) => row.map((on, x) => (on ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('');
  $('qr').innerHTML = `<svg viewBox="0 0 ${n} ${n}" role="img" aria-label="QR"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path d="${path}"/></svg>`;
}
async function busy(what: () => Promise<Room>): Promise<void> {
  say(T('正在连接……', 'Connecting…'));
  document.body.classList.add('busy');
  try { enter(await what()); } catch (e) { trouble(e); } finally { document.body.classList.remove('busy'); }
}
$('open').onclick = () => { sound.wake(); void busy(() => Room.open(about)); };
$('join').onsubmit = (e) => { e.preventDefault(); sound.wake(); void busy(() => Room.join($<HTMLInputElement>('typed').value, about)); };
$('begin').onclick = () => { round++; room!.say({ begin: round }); begin(round); };
for (const id of ['leave', 'out']) $(id).onclick = () => { room?.leave(); quit(); };
$('again').onclick = () => { match?.end(); match = null; round++; room!.say({ begin: round }); begin(round); };
function quit(): void { match?.end(); match = null; sim = null; room = null; loop.stop(); say(''); show('start'); }

// ---- the round ----
const sound = new Synth({ star: [['triangle', 660, 990, 0.12, 0.2]], dash: [['hiss', 900, 300, 0.12, 0.12]], won: [['triangle', 523, 523, 0.14, 0.2], ['triangle', 784, 784, 0.3, 0.2]] });
const canvas = $<HTMLCanvasElement>('field');
const g = canvas.getContext('2d')!;
const bits = new Bits('#1d2433');
const keys = new Keys({ KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'dash' }, () => !!match);
const thumbs = new Thumbs<'dash'>($('pad'), $('stick'), () => sound.wake());

function begin(n: number): void {
  const r = room!;
  round = n;
  match?.end();
  keys.clear();
  bits.clear();
  if (r.host) sim = new Sim((Math.random() * 2 ** 31) | 0, r.seats.map((s) => s.id), (e) => match!.tell(e));
  match = new Match<State, Act>(r, {
    read: () => {
      const t = thumbs.take();
      const p = thumbs.pulled;
      const a = { x: p ? p.dx / 46 : keys.axis('left', 'right'), y: p ? p.dy / 46 : keys.axis('up', 'down'), dash: keys.hit('dash') || t.has('dash') };
      keys.flush();
      return a;
    },
    step: (inputs) => sim!.step(inputs),
    save: () => sim!.s,
    told: (e: Event) => {
      sound.play(e.kind);
      if (e.kind !== 'dash') for (let i = 0; i < 12; i++) bits.add({ kind: 'dot', x: e.x, y: e.y, vx: Math.cos(i * 0.52) * 160, vy: Math.sin(i * 0.52) * 160, drag: 3, t: 0.6, r: 6, color: '#ffc531' });
    },
    // Others can send anything, so only what makes sense goes on to the rules.
    check: (a) => (a && Number.isFinite(a.x) && Number.isFinite(a.y) ? { x: Math.max(-1, Math.min(1, a.x)), y: Math.max(-1, Math.min(1, a.y)), dash: a.dash === true } : null),
    hold: (a) => ({ ...a, dash: false }),
    glide: ['x', 'y'],
    leap: 200,
    own: Sim.own,
  }, n);
  show('play');
  loop.start();
}

const loop = new Loop((dt) => {
  if (!match) return;
  loop.steps(dt, () => match?.step());
  const s = match?.state(loop.between);
  const k = Math.min(innerWidth / W, innerHeight / H);
  const dpr = Math.min(2, devicePixelRatio);
  if (canvas.width !== Math.round(innerWidth * dpr) || canvas.height !== Math.round(innerHeight * dpr)) { canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr); }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#1d2433'; g.fillRect(0, 0, canvas.width, canvas.height);
  g.setTransform(k * dpr, 0, 0, k * dpr, ((innerWidth - W * k) / 2) * dpr, ((innerHeight - H * k) / 2) * dpr);
  g.fillStyle = '#2a3348'; g.fillRect(0, 0, W, H);
  if (s) {
    for (const p of s.stars) star(g, p.x, p.y, 17, '#ffc531', 0, '#1d2433');
    for (const p of s.players) {
      g.fillStyle = color(p.id); g.beginPath(); g.arc(p.x, p.y, 22, 0, 7); g.fill();
      if (p.id === room?.me) { g.strokeStyle = '#fff'; g.lineWidth = 4; g.stroke(); }
      if (!room?.seats.some((x) => x.id === p.id)) { g.fillStyle = '#2a3348cc'; g.fill(); }
    }
    bits.draw(g, dt);
    $('score').replaceChildren(...s.players.map((p) => { const b = document.createElement('b'); b.style.setProperty('--c', color(p.id)); b.textContent = `${nameOf(p.id)} ${p.score}/${GOAL}`; return b; }));
  }
  const over = !!s && s.won >= 0;
  $('over').hidden = !over;
  if (over) { $('won').textContent = s.won === room?.me ? T('你赢了！', 'You won!') : T(`${nameOf(s.won)} 赢了`, `${nameOf(s.won)} won`); $('again').hidden = !room?.host; }
  const host = room?.seats[0];
  $('hold').hidden = over || !match?.waiting;
  $('hold').textContent = host?.away ? T('房主切到别的地方了，等他回来继续。', 'The host is looking at something else. The round goes on when they are back.') : T('等房主的消息……', 'Waiting for the host…');
});

const given = location.hash.slice(1);
show('start');
if (given) { $<HTMLInputElement>('typed').value = given; $('typed').focus(); }
// For the test, which plays by what is on the screen.
Object.assign(window, { duo: () => ({ me: room?.me, state: match?.state() }) });
