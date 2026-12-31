// Tennis with a phone as the racket: the page on a computer shows the court, and the same page on a phone, opened by the
// code in its address, is what one swings. It is there to find out on real devices how late and how right swings
// arrive, so it shows its numbers, and has a test that asks for one swing after another.
import { fillWindow, Loop, Motion, Rng, SenseError, type NoSense, type Swing, Synth } from '../../src';
import { Handset, LanError, meet, meetTabs, qr, type Remote, Remotes, type Why } from '../../src/lan';

const zh = navigator.language.startsWith('zh');
const T = (a: string, b: string) => (zh ? a : b);
const WHY: Record<Why, string> = {
  solo: '',
  unsupported: T('这个浏览器不能连接别的设备。', 'This browser cannot connect to others.'),
  offline: T('连不上配对服务，请检查网络后重试。', 'The meeting service does not answer. Check the connection and try again.'),
  unknown: T('大屏幕已经不在了，请重新扫码。', 'That screen is gone. Scan the code again.'),
  full: T('已经有一部手机在用了。先在电脑上点“换手机”。', 'Another phone is in use. Press “Another phone” on the computer first.'),
  closed: T('现在不能连接。', 'It cannot connect now.'),
  game: T('这个码是别的游戏的。', 'That code is for another game.'),
  version: T('两边的版本不一样，请都刷新网页。', 'The versions differ. Reload the page on both.'),
  blocked: T('浏览器不允许访问本地网络，请在网站设置里打开。', 'The browser may not reach the local network. Allow it in the site settings.'),
  hostblocked: T('电脑上的浏览器不允许访问本地网络，请在地址栏左边的网站设置里打开。', 'The browser on the computer may not reach the local network. Allow it in the site settings beside the address.'),
  unreachable: T('连不到电脑。请确认两边是同一个 Wi-Fi，没有开 VPN。', 'Cannot reach the computer. Be on the same Wi-Fi without a VPN.'),
};
const NOSENSE: Record<NoSense, string> = {
  denied: T('没有得到传感器的允许。请重新打开网页再试，并选“允许”。', 'The sensors are not allowed. Open the page again and choose “Allow”.'),
  none: T('这台设备没有动作传感器。', 'This device has no motion sensors.'),
  busy: T('传感器现在用不了。', 'The sensors cannot be used now.'),
  unsupported: T('要用 https 打开网页才能用传感器。', 'The sensors need a page opened over https.'),
};
const $ = <E extends HTMLElement>(id: string) => document.getElementById(id) as E;
document.documentElement.lang = zh ? 'zh-CN' : 'en';
if (!zh) {
  for (const el of document.querySelectorAll<HTMLElement>('[data-en]')) el.textContent = el.dataset.en!;
  for (const el of document.querySelectorAll<HTMLElement>('[data-en-label]')) el.setAttribute('aria-label', el.dataset.enLabel!);
}
/** Set by build.mjs, for a page that is not on the same address as the service. */
declare const MEET: string;
// `?meet=tabs` needs no service, for two tabs of one browser. `?meet=https://…` asks another one.
const where = new URLSearchParams(location.search).get('meet') ?? (MEET || location.origin);
const about = { game: 'swing', version: 1, meet: where === 'tabs' ? meetTabs() : meet(where), most: 1 };
const reason = (e: unknown) => (e instanceof LanError ? WHY[e.why] : e instanceof SenseError ? NOSENSE[e.why] : String(e));

const synth = new Synth({
  hit: [['triangle', 520, 180, 0.12, 0.5], ['hiss', 3000, 500, 0.08, 0.4]], wall: ['triangle', 260, 120, 0.1, 0.3],
  miss: ['sawtooth', 200, 80, 0.3, 0.2], ask: ['sine', 880, 880, 0.12, 0.4], ok: ['sine', 660, 1320, 0.15, 0.3],
});

const code = location.hash.slice(1);
if (code) phone(code); else void screen();

// ---- the phone ----
function phone(code: string): void {
  $('phone').hidden = false;
  const say = (text: string) => { $('say').textContent = text; };
  say(T('握紧手机，周围留出空间。浏览器会问能不能用动作传感器，请选“允许”。', 'Hold on tight, and mind what is around you. The browser asks for the motion sensors: choose “Allow”.'));
  const motion = new Motion();
  const ready = () => say(T('已连接。像球拍一样握着，上端对准大屏幕，按“对准”。然后发球，挥！', 'Connected. Hold it like a racket, point its upper end at the screen and press the first button. Then serve, and swing!'));
  $('join').onclick = async () => {
    synth.wake();
    $<HTMLButtonElement>('join').disabled = true;
    try {
      // First of all, because an iPhone only asks in a press.
      await motion.open();
      say(T('正在连接……', 'Connecting…'));
      const handset = await Handset.join(code, { ...about, motion });
      handset.buttons($('phone'));
      handset.say({ device: navigator.userAgent });
      // For the test: all that the sensors say, to find out afterwards why a swing was not taken for one.
      let rows: (number | null)[][] | null = null, since = 0;
      const row = (kind: number, ...all: (number | null | undefined)[]) => { if (rows && rows.length < 20000) rows.push([Math.round(performance.now() - since), kind, ...all.map((v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : null))]); };
      addEventListener('deviceorientation', (e) => row(0, e.alpha, e.beta, e.gamma));
      addEventListener('devicemotion', (e) => row(1, e.acceleration?.x, e.acceleration?.y, e.acceleration?.z, e.accelerationIncludingGravity?.x, e.accelerationIncludingGravity?.y, e.accelerationIncludingGravity?.z));
      handset.on('said', (m) => {
        if (m?.record === true) { rows = []; since = performance.now(); }
        if (m?.record === false && rows) { const all = rows; rows = null; for (let i = 0; i < all.length; i += 150) handset.say({ rows: all.slice(i, i + 150) }); handset.say({ rows: [], end: true }); }
      });
      handset.on('said', (m) => { if (m?.sound === 'hit' || m?.sound === 'miss') synth.play(m.sound); });
      handset.on('link', (up) => { if (up) ready(); else say(T('连接断了，正在重连……', 'The connection broke. Trying to come back…')); });
      handset.on('ended', () => { for (const id of ['level', 'hit']) $(id).hidden = true; $('join').hidden = false; $<HTMLButtonElement>('join').disabled = false; motion.shut(); say(T('已和大屏幕断开。', 'Disconnected from the screen.')); });
      $('level').onclick = () => { motion.level(); say(T('对准了。随时可以再按一次重新对准。', 'Done. Press it again whenever it feels off.')); };
      $('join').hidden = true;
      $('level').hidden = $('hit').hidden = false;
      ready();
      Object.assign(window, { swing: { motion, handset } });
    } catch (e) { motion.shut(); $<HTMLButtonElement>('join').disabled = false; say(reason(e)); }
  };
}

// ---- the screen ----
async function screen(): Promise<void> {
  $('screen').hidden = false;
  const canvas = document.querySelector('canvas')!, g = canvas.getContext('2d')!;
  let k = fillWindow(canvas);
  addEventListener('resize', () => { k = fillWindow(canvas); });
  addEventListener('pointerdown', () => synth.wake());
  addEventListener('keydown', () => synth.wake());

  let racket: Remote | null = null, device = '', idle = '';
  const tell = (text: string, small = '') => { const s = document.createElement('small'); s.textContent = small; $('told').replaceChildren(text, s); };

  // How late and how right the swings were.
  const seen: { late: number; off: number | null; speed: number }[] = [];
  const mean = (all: number[]) => all.reduce((a, b) => a + b, 0) / (all.length || 1);
  const spread = (all: number[]) => { const m = mean(all); return Math.sqrt(mean(all.map((v) => (v - m) ** 2))); };
  const middle = (all: number[]) => [...all].sort((a, b) => a - b)[all.length >> 1] ?? 0;
  function numbers(last?: Swing): void {
    const late = seen.map((s) => s.late), off = seen.flatMap((s) => (s.off === null ? [] : [s.off]));
    const ms = (v: number) => `${Math.round(v)} ms`;
    const rows: [string, string][] = [
      [T('网络来回', 'There and back'), racket ? ms(racket.ping) : '–'],
      [T('挥拍到收到（中位数）', 'Swing to here (median)'), late.length ? ms(middle(late)) : '–'],
      [T('最慢一次', 'The slowest'), late.length ? ms(Math.max(...late)) : '–'],
      [T('平均早晚', 'Early or late'), off.length ? `${mean(off) > 0 ? '+' : ''}${ms(mean(off))}` : '–'],
      [T('早晚的波动', 'How much that varies'), off.length > 1 ? `±${ms(spread(off))}` : '–'],
      [T('这一拍的速度', 'Speed of this one'), last ? `${Math.round(last.speed)}°/s` : '–'],
      [T('这一拍的方向', 'Way of this one'), last ? NAMES[wayOf(last)] : '–'],
    ];
    document.querySelector('#numbers dl')!.replaceChildren(...rows.flatMap(([a, b]) => { const [t, d] = [document.createElement('dt'), document.createElement('dd')]; t.textContent = a; d.textContent = b; return [t, d]; }));
  }
  const NAMES = { left: T('← 左', '← left'), right: T('→ 右', '→ right'), up: T('↑ 上', '↑ up'), down: T('↓ 下', '↓ down') };
  type Way = keyof typeof NAMES;
  const wayOf = (s: Swing): Way => (Math.abs(s.x) > Math.abs(s.y) ? (s.x > 0 ? 'right' : 'left') : s.y > 0 ? 'down' : 'up');

  // The ball flies by the clock and not in steps, so that one can ask where it was when somebody swung.
  const rng = new Rng(Date.now());
  /** From how many milliseconds off the ball is missed. */
  const REACH = 200;
  let ball: { in: boolean; from: number; till: number; x: number; to: number; high: number } | null = null;
  let score = 0, best = 0, lives = 3, stopped = 0;
  const fly = (come: boolean, now: number, secs: number, to: number, high = 0.45) => { ball = { in: come, from: now, till: now + secs * 1000, x: ball?.to ?? 0, to, high }; };
  function scores(): void { const s = document.createElement('small'); s.textContent = T(`最多 ${best} · 还能漏 ${lives} 个`, `best ${best} · ${lives} left`); $('score').replaceChildren(String(score), s); }
  function serve(now: number): void {
    if (ball || test) return;
    if (!lives) { lives = 3; score = 0; }
    tell('');
    scores();
    fly(true, now, 1.7, rng.range(-0.5, 0.5));
  }
  const sound = (name: 'hit' | 'miss') => { synth.play(name); racket?.say({ sound: name }); };
  function swung(s: Swing, now: number): void {
    const at = now - s.ago;
    let off: number | null = null;
    if (ball?.in && Math.abs(at - ball.till) < REACH) {
      off = at - ball.till;
      score++;
      best = Math.max(best, score);
      sound('hit');
      racket?.rumble(0.06);
      tell(Math.abs(off) < 50 ? T('正好！', 'Perfect!') : off < 0 ? T('早了一点', 'A bit early') : T('晚了一点', 'A bit late'), `${off > 0 ? '+' : ''}${Math.round(off)} ms`);
      // Hit too early it goes to one side, too late to the other. A hard swing makes it fast, one that goes up makes it high and slow, and one that goes down is a smash.
      const way = wayOf(s), quick = Math.max(0.45, 1.1 - s.speed / 2500);
      if (way === 'up' || way === 'down') $('told').firstChild!.textContent = way === 'up' ? T('高球！', 'Lob!') : T('扣杀！', 'Smash!');
      fly(false, now, way === 'up' ? quick * 1.5 : way === 'down' ? quick * 0.6 : quick, Math.max(-0.9, Math.min(0.9, (off / REACH) * 0.9)), way === 'up' ? 1 : way === 'down' ? 0.1 : 0.45);
      scores();
    }
    seen.push({ late: s.ago, off, speed: s.speed });
    if (seen.length > 40) seen.shift();
    numbers(s);
  }
  function rally(now: number): void {
    if (!ball) return;
    if (!ball.in && now >= ball.till) { synth.play('wall'); fly(true, now, Math.max(0.85, 1.5 - score * 0.03), rng.range(-0.6, 0.6)); }
    // A swing may still be on its way when the ball is past.
    else if (ball.in && now > ball.till + REACH + 150) {
      ball = null;
      lives--;
      sound('miss');
      tell(lives ? T('漏了', 'Missed') : T(`结束，打中 ${score} 个`, `Over. ${score} hit`), T('按手机上的“发球”继续', 'Press “Serve” on the phone to go on'));
      scores();
    }
  }

  // The test asks for one way after another, and then for no swing at all.
  let test: { asks: Way[]; at: number; since: number; begun: number; got: { ask: Way; way: Way | null; late: number; speed: number; more: string[] }[]; idle: number } | null = null;
  /** What the phone felt during the last test, and what was asked and found meanwhile. */
  let record: { rows: unknown[]; asks: unknown[]; swings: unknown[] } = { rows: [], asks: [], swings: [] };
  const PAUSE = 1200, ANSWER = 4000, STILL = 5000;
  function begin(): void {
    if (!racket) return;
    ball = null;
    const asks = (['left', 'right', 'up', 'down'] as Way[]).flatMap((w) => [w, w, w]);
    for (let i = asks.length - 1; i > 0; i--) { const j = Math.floor(rng.range(0, i + 1)); [asks[i], asks[j]] = [asks[j], asks[i]]; }
    racket.say({ record: true });
    record = { rows: [], asks: [], swings: [] };
    test = { asks, begun: performance.now(), at: -1, since: performance.now(), got: [], idle: 0 };
    tell(T('看到箭头就往那边挥一下', 'Swing the way the arrow says'), T('每次挥完，慢慢回到对准屏幕的姿势', 'After each one, slowly point at the screen again'));
  }
  function testing(now: number, s: Swing | null): void {
    const t = test!, past = now - t.since, last = t.got[t.at];
    if (s) {
      numbers(s);
      record.swings.push([Math.round(now - s.ago - t.begun), wayOf(s), +s.x.toFixed(2), +s.y.toFixed(2), Math.round(s.speed)]);
      if (t.at >= t.asks.length) t.idle++;
      else if (last && !last.way) { Object.assign(last, { way: wayOf(s), late: s.ago, speed: s.speed }); t.since = now; synth.play('ok'); tell(NAMES[last.way!]); }
      else if (last) last.more.push(`${NAMES[wayOf(s)]} ${Math.round(s.speed)}`);
    }
    if (t.at >= t.asks.length) { if (past > STILL) finish(); return; }
    if (last && !last.way ? past < ANSWER : past < (t.at < 0 ? 3000 : PAUSE)) return;
    t.at++;
    t.since = now;
    if (t.at === t.asks.length) { tell(T('现在拿着别动', 'Now hold it still'), T('5 秒，看会不会误报', 'For 5 seconds, to see whether it takes nothing for a swing')); return; }
    record.asks.push([Math.round(now - t.begun), t.asks[t.at]]);
    t.got.push({ ask: t.asks[t.at], way: null, late: 0, speed: 0, more: [] });
    synth.play('ask');
    tell(NAMES[t.asks[t.at]], `${t.at + 1} / ${t.asks.length}`);
  }
  function finish(): void {
    const { got, idle: still } = test!;
    test = null;
    racket?.say({ record: false });
    $('save').hidden = true;
    tell('');
    const heard = got.filter((a) => a.way), late = heard.map((a) => a.late);
    document.querySelector('#result pre')!.textContent = [
      T(`认出挥拍：${heard.length} / ${got.length}`, `Swings noticed: ${heard.length} / ${got.length}`),
      T(`方向正确：${heard.filter((a) => a.way === a.ask).length} / ${heard.length}`, `Right way: ${heard.filter((a) => a.way === a.ask).length} / ${heard.length}`),
      T(`多算的挥拍：${got.reduce((n, a) => n + a.more.length, 0)}，静止时误报：${still}`, `Swings too many: ${got.reduce((n, a) => n + a.more.length, 0)}, while held still: ${still}`),
      T(`挥拍到收到：中位数 ${Math.round(middle(late))} ms，最慢 ${Math.round(Math.max(0, ...late))} ms`, `Swing to here: median ${Math.round(middle(late))} ms, slowest ${Math.round(Math.max(0, ...late))} ms`),
      T(`网络来回：${racket?.ping ?? '?'} ms`, `There and back: ${racket?.ping ?? '?'} ms`),
      ...(Object.keys(NAMES) as Way[]).map((w) => `${NAMES[w]}: ${got.filter((a) => a.ask === w).map((a) => (!a.way ? T('没认出', 'missed') : `${Math.round(a.speed)}${a.more.length ? T(`（多算 ${a.more.join('、')}）`, ` (and ${a.more.join(', ')})`) : ''}`)).join(T('，', ', '))}`),
      T(`错的：${heard.filter((a) => a.way !== a.ask).map((a) => `${NAMES[a.ask]}→${NAMES[a.way!]}`).join('，') || '无'}`, `Wrong: ${heard.filter((a) => a.way !== a.ask).map((a) => `${NAMES[a.ask]} taken for ${NAMES[a.way!]}`).join(', ') || 'none'}`),
      T(`手机：${device}`, `Phone: ${device}`), T(`电脑：${navigator.userAgent}`, `Computer: ${navigator.userAgent}`),
    ].join('\n');
    $('result').hidden = false;
  }
  $('play').onclick = () => { test = null; $('result').hidden = true; tell(idle); };
  $('test').onclick = () => { $('result').hidden = true; begin(); };
  $('done').onclick = () => { $('result').hidden = true; tell(idle); };
  $('save').onclick = () => {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([JSON.stringify({ device, result: document.querySelector('#result pre')!.textContent, ...record })], { type: 'application/json' }));
    a.href = url; a.download = 'swing.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
  $('copy').onclick = () => { void navigator.clipboard?.writeText(document.querySelector('#result pre')!.textContent!).then(() => { $('copy').textContent = T('已复制', 'Copied'); }, () => {}); };

  const loop = new Loop(() => {
    const now = performance.now();
    if (racket && !racket.away) {
      const s = racket.swung();
      if (racket.hit('serve')) serve(now);
      racket.flush();
      if (test) testing(now, s); else { if (s) swung(s, now); rally(now); }
    }
    draw(now);
  });
  /** Where something is on the picture: `x` from -1 to 1 across the court, `z` from 0, here, to 1, over there. */
  const spot = (x: number, y: number, z: number): [number, number, number] => { const s = 1 / (1 + z * 3), size = Math.min(innerWidth, innerHeight * 1.4); return [innerWidth / 2 + x * size * 0.5 * s, innerHeight * 0.34 + (0.55 - y) * innerHeight * s, s]; };
  function draw(now: number): void {
    g.setTransform(k, 0, 0, k, 0, 0);
    g.fillStyle = '#12352b'; g.fillRect(0, 0, innerWidth, innerHeight);
    const quad = (fill: string, ...at: [number, number, number][]) => { g.fillStyle = fill; g.beginPath(); for (const p of at) { const [x, y] = spot(...p); g.lineTo(x, y); } g.fill(); };
    quad('#2f7d5f', [-1, 0, 0], [1, 0, 0], [1, 0, 1], [-1, 0, 1]);
    quad('#1b4a3b', [-1, 0, 1], [1, 0, 1], [1, 0.9, 1], [-1, 0.9, 1]);
    for (const [a, b] of [[-0.02, 0.02], [-1, -0.96], [0.96, 1]]) quad('#dff0e4', [a, 0, 0], [b, 0, 0], [b, 0, 1], [a, 0, 1]);
    quad('#ffffff30', [-1, 0, 0.5], [1, 0, 0.5], [1, 0.22, 0.5], [-1, 0.22, 0.5]);
    if (ball) {
      const f = (now - ball.from) / (ball.till - ball.from), z = ball.in ? 1 - f : f, x = ball.x + (ball.to - ball.x) * f, y = 0.3 + ball.high * Math.sin(Math.PI * Math.min(1, Math.max(0, f)));
      if (z > -0.25) {
        const [sx, sy, s] = spot(x, 0, z), [bx, by] = spot(x, y, z);
        g.fillStyle = '#0004'; g.beginPath(); g.ellipse(sx, sy, 26 * s, 9 * s, 0, 0, 7); g.fill();
        // It lights up when it is time.
        g.fillStyle = ball.in && Math.abs(now - ball.till) < 90 ? '#fff' : '#e8f04a'; g.beginPath(); g.arc(bx, by, 30 * s, 0, 7); g.fill();
      }
    }
    if (racket) {
      // It follows the phone, which shows at a glance how late that is.
      // As far for a degree up and down as to the sides.
      const { x, y } = racket.point, far = innerWidth * 0.4 / 60, keep = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
      const cx = keep(innerWidth / 2 + x * far, 60, innerWidth - 60), cy = keep(innerHeight * 0.62 + y * far, 70, innerHeight - 70);
      g.globalAlpha = racket.away ? 0.3 : 0.9;
      g.lineWidth = 8; g.strokeStyle = '#ff8a5c'; g.beginPath(); g.ellipse(cx, cy, 44, 56, 0, 0, 7); g.stroke();
      g.beginPath(); g.moveTo(cx, cy + 56); g.lineTo(cx, cy + 116); g.stroke();
      g.globalAlpha = 1;
    }
  }

  try {
    const remotes = await Remotes.open(about);
    const invite = () => {
      $('code').textContent = remotes.code;
      const cells = qr(`${location.href.split('#')[0]}#${remotes.code}`), n = cells.length + 8;
      $('qr').innerHTML = `<svg viewBox="0 0 ${n} ${n}" role="img" aria-label="QR"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path d="${cells.flatMap((row, y) => row.map((on, x) => (on ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('')}"/></svg>`;
    };
    invite();
    numbers();
    scores();
    remotes.on('come', (r) => { racket = r; device = ''; seen.length = 0; $('invite').hidden = true; idle = T('在手机上对准，再按“发球”', 'Point the phone at the screen, then press “Serve”'); tell(idle); numbers(); });
    remotes.on('gone', () => { racket = null; ball = null; test = null; tell(''); $('invite').hidden = false; });
    remotes.on('away', (r) => {
      // The ball waits in the air.
      if (r.away) { stopped = performance.now(); tell(T('手机暂时离开了', 'The phone is away'), T('点亮手机、回到这个网页就能继续', 'Wake it up and go back to its page')); }
      else { const gap = performance.now() - stopped; if (ball) { ball.from += gap; ball.till += gap; } if (test) test.since += gap; tell(''); }
    });
    remotes.on('said', (_, m) => { if (Array.isArray(m?.rows) && record.rows.length < 20000) record.rows.push(...m.rows); if (m?.end) $('save').hidden = false; });
    remotes.on('said', (_, m) => { if (typeof m?.device === 'string') device = m.device.slice(0, 300); });
    remotes.on('missed', (why) => { $('door').textContent = why === 'blocked' ? WHY.hostblocked : T('有手机想连，但没连上。', 'A phone tried to connect and could not.'); });
    remotes.on('door', (open) => { $('door').textContent = open ? '' : T('配对服务断开了，正在重连。', 'Lost the meeting service, trying again.'); if (open) invite(); });
    $('other').onclick = () => { if (racket) remotes.remove(racket); };
    Object.assign(window, { swing: { remotes, seen, state: () => ({ ball, score, lives, test }) } });
    loop.start();
  } catch (e) { $('door').textContent = reason(e); $('qr').hidden = true; numbers(); loop.start(); }
}
