// `Motion`, `Mic` and `Webcam` with sensors made of numbers, a microphone that hums and a camera that sees
// a white square go from left to right. No real device is needed, and none has been asked.
import { build } from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };
const near = (a, b, by) => Math.abs(a - b) <= by;
const dir = mkdtempSync(join(tmpdir(), 'senses-'));
{
  const rate = 48000, n = rate * 2, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  // With overtones, as a voice has. The lowest is what counts.
  for (let i = 0; i < n; i++) { const t = (i / rate) * 2 * Math.PI * 220; b.writeInt16LE(Math.round(6000 * (Math.sin(t) + 0.6 * Math.sin(2 * t) + 0.4 * Math.sin(3 * t))), 44 + i * 2); }
  writeFileSync(join(dir, 'hum.wav'), b);
  const [w, h] = [320, 240], all = [Buffer.from(`YUV4MPEG2 W${w} H${h} F30:1 Ip A1:1 C420jpeg\n`)];
  // It stays in the left third of what the camera sees, which is on the right in a mirror.
  for (let f = 0; f < 30; f++) {
    const y = Buffer.alloc(w * h, 40);
    for (let j = 90; j < 150; j++) y.fill(230, j * w + 10 + f, j * w + 60 + f);
    all.push(Buffer.from('FRAME\n'), y, Buffer.alloc((w * h) / 2, 128));
  }
  writeFileSync(join(dir, 'square.y4m'), Buffer.concat(all));
}
const js = (await build({ stdin: { contents: `import { Mic, Motion, SenseError, Webcam } from './src'; Object.assign(window, { Mic, Motion, SenseError, Webcam });`, resolveDir: '.', loader: 'ts' }, bundle: true, format: 'iife', write: false })).outputFiles[0].text;
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${join(dir, 'hum.wav')}`, `--use-file-for-fake-video-capture=${join(dir, 'square.y4m')}`] });
const errors = [];
const visit = async (permissions = ['microphone', 'camera', 'accelerometer', 'gyroscope'], address = 'https://game.test/') => {
  const p = await (await browser.newContext({ permissions, viewport: { width: 400, height: 300 } })).newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: `<!doctype html><script>${js}</script>` }));
  await p.goto(address);
  await p.evaluate(() => {
    window.why = (x) => x.then(() => 'open', (e) => (e instanceof SenseError ? e.why : String(e)));
    window.lean = (beta, gamma, alpha = 0, type = 'deviceorientation', more = {}) => { const e = new DeviceOrientationEvent(type, { alpha, beta, gamma }); Object.assign(e, more); dispatchEvent(e); };
    window.shove = (acceleration, accelerationIncludingGravity) => dispatchEvent(new DeviceMotionEvent('devicemotion', { acceleration, accelerationIncludingGravity }));
    window.turn = (angle) => Object.defineProperty(screen.orientation, 'angle', { value: angle, configurable: true });
    // Opened while it is held like this.
    window.begin = async (beta, gamma, alpha) => { const m = new Motion(), o = m.open(); await new Promise((f) => setTimeout(f, 20)); lean(beta, gamma, alpha); await o; return m; };
  });
  return p;
};
const p = await visit();

// ---- moving the device ----
check('a computer without sensors says so', (await p.evaluate(() => why(new Motion().open()))) === 'none');
{
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('DeviceOrientation.setDeviceOrientationOverride', { alpha: 0, beta: 40, gamma: 0 });
  const live = await p.evaluate(async () => { window.m = new Motion(); await m.open(); return m.live; });
  await cdp.send('DeviceOrientation.setDeviceOrientationOverride', { alpha: 0, beta: 60, gamma: 0 });
  const y = await p.waitForFunction(() => m.tilt.y > 0.5 && m.tilt.y, null, { timeout: 3000 }).then((h) => h.jsonValue(), () => 0);
  check('it hears what the browser itself tells', live && y > 0.5, `${live} ${y}`);
  await p.evaluate(() => m.shut());
  await cdp.send('DeviceOrientation.clearDeviceOrientationOverride');
}
{
  const t = await p.evaluate(async () => {
    const m = await begin(45, 0), out = {}, see = (n) => { out[n] = { ...m.tilt }; };
    see('middle'); lean(46, 1); see('still'); lean(65, 0); see('near'); lean(20, 0); see('far'); lean(89.9, 0); see('all');
    // The right edge goes down.
    lean(0, 20); m.level(); lean(0, 30); see('level');
    lean(0, 0); m.level(); lean(0, 15); see('right'); lean(0, -15); see('left');
    m.shut(); see('shut');
    return out;
  });
  check('how it is held at first is the middle, and trembling does not count', !t.middle.x && !t.middle.y && !t.still.x && !t.still.y, JSON.stringify(t));
  check('the near edge down is down, the far edge down is up', near(t.near.y, 0.78, 0.03) && near(t.far.y, -1, 0.03) && near(t.near.x, 0, 0.01), JSON.stringify(t));
  check('further than all the way is all the way', near(Math.hypot(t.all.x, t.all.y), 1, 0.001));
  check('the right edge down is right, the left one left', t.right.x > 0.5 && near(t.left.x, -t.right.x, 0.001) && near(t.right.y, 0, 0.01), JSON.stringify(t));
  check('level makes a new middle', t.level.x > 0.2 && t.level.x < 0.5, JSON.stringify(t.level));
  check('shut, it is in the middle', !t.shut.x && !t.shut.y);
}
{
  // Turned to the left, so that what was the right edge is on top and the upper one is on the left: leaning the screen to the right lifts the upper edge of the device.
  const t = await p.evaluate(async () => {
    turn(90);
    const m = await begin(0, -45), a = { ...m.tilt };
    lean(15, -45); const right = { ...m.tilt };
    lean(0, -65); const near = { ...m.tilt };
    turn(270); lean(0, 45); m.level(); lean(-15, 45); const other = { ...m.tilt };
    m.shut(); turn(0);
    return { a, right, near, other };
  });
  check('on its side, right is still right and down is down', t.right.x > 0.3 && near(t.near.x, 0, 0.01) && t.near.y > 0.5 && t.other.x > 0.3, JSON.stringify(t));
}
{
  const t = await p.evaluate(async () => {
    const m = await begin(90, 0, 10); m.turned();
    for (let a = 10; a >= -20; a -= 2) lean(90, 0, (a + 360) % 360); const right = m.turned();
    for (let b = 90; b <= 110; b += 2) lean(b, 0, 340); const up = m.turned(), none = m.turned();
    // Flat on the table, it turns about what is now upright.
    lean(0, 0, 0); m.turned(); for (let a = 0; a <= 30; a += 2) lean(0, 0, a); const left = m.turned();
    m.shut();
    return { right, up, none, left };
  });
  check('turning right by 30 degrees is 30 to the right, past north as well', near(t.right[0], 30, 0.2) && near(t.right[1], 0, 0.2), JSON.stringify(t));
  check('looking up by 20 is 20 up, and is told once', near(t.up[1], -20, 0.2) && near(t.up[0], 0, 0.2) && !t.none[0] && !t.none[1], JSON.stringify(t));
  check('held flat, turning is turning too', near(t.left[0], -30, 0.2), JSON.stringify(t));
}
{
  const t = await p.evaluate(async () => {
    const m = await begin(0, 0), out = [m.heading];
    lean(0, 0, 270, 'deviceorientationabsolute'); out.push(m.heading);
    lean(90, 0, 270, 'deviceorientationabsolute'); out.push(m.heading);
    lean(0, 0, 0, 'deviceorientation', { webkitCompassHeading: 45 }); out.push(m.heading);
    m.shut();
    return out;
  });
  check('without a compass there is no heading', t[0] === null);
  check('with one, east is 90, held flat or upright, and on an iPhone', near(t[1], 90, 0.1) && near(t[2], 90, 0.1) && near(t[3], 45, 0.1), t.join());
}
{
  // Held flat like a pointer, looking east, and then swung. Real time has to pass between the events.
  const t = await p.evaluate(async () => {
    const m = await begin(0, 0, 270), out = {}, rest = (ms) => new Promise((f) => setTimeout(f, ms));
    lean(0, 0, 250); out.right = { ...m.point };
    lean(30, 0, 270); out.up = { ...m.point };
    // Turned about its own length it still points there.
    lean(0, 60, 270); out.rolled = { ...m.point };
    // From one angle to another in so many milliseconds, slow at both ends.
    const sweep = async (at, ms) => { const from = performance.now(); let k = 0, told = null; while (k < 1) { await rest(8); k = Math.min(1, (performance.now() - from) / ms); at((1 - Math.cos(k * Math.PI)) / 2); const s = m.swung(); if (s) told = { ...s, k, n: (told?.n ?? 0) + 1 }; } for (let i = 0; i < 6; i++) { await rest(16); at(1); const s = m.swung(); if (s) told = { ...s, k, n: (told?.n ?? 0) + 1 }; } return told; };
    out.slow = await sweep((k) => lean(0, 0, 270 - 60 * k), 900);
    out.r = await sweep((k) => lean(0, 0, 210 + 100 * k), 200);
    out.l = await sweep((k) => lean(0, 40, 310 - 100 * k), 200);
    out.back = [await sweep((k) => lean(0, 0, 210 + 60 * k), 150), await sweep((k) => lean(0, 0, 270 - 90 * k), 150)];
    lean(0, 0, 270); m.level(); await rest(60); lean(0, 0, 270); m.swung();
    out.u = await sweep((k) => lean(80 * k, 0, 270), 200);
    out.d = await sweep((k) => lean(80 - 100 * k, 0, 270), 200);
    // Up and down a slower one is enough, and going back after it is none.
    const pause = async (b) => { lean(b, 0, 270); await rest(60); lean(b, 0, 270); await rest(800); lean(b, 0, 270); await rest(40); lean(b, 0, 270); m.swung(); };
    await pause(0);
    out.weak = [await sweep((k) => lean(40 * k, 0, 270), 280)]; await pause(0); out.weak.push(await sweep((k) => lean(0, 0, 270 - 40 * k), 280));
    await pause(0);
    out.over = [];
    for (const [b, ms] of [[70, 160], [70, 320], [50, 200]]) { await pause(b); out.over.push(await sweep((k) => lean(b + 60 * k, 0, 270), ms)); }
    out.past = { ...m.point };
    await pause(130); out.over.push(await sweep((k) => lean(130 - 60 * k, 0, 270), 200)); await pause(0);
    out.home = [await sweep((k) => lean(80 * k, 0, 270), 160), await sweep((k) => lean(80 - 80 * k, 0, 270), 420)];
    // Held like a phone, upright, it points past the screen.
    lean(90, 0, 270); await rest(60); lean(90, 0, 270); m.level(); m.swung(); out.zero = { ...m.point };
    out.f = await sweep((k) => lean(90 - 90 * k, 0, 270), 200);
    m.shut(); out.shut = m.swung();
    return out;
  });
  const way = (s, x, y) => s && s.n === 1 && near(s.x, x, 0.25) && near(s.y, y, 0.25);
  check('where the upper edge points, however it is turned', near(t.right.x, 20, 0.1) && near(t.right.y, 0, 0.1) && near(t.up.y, -30, 0.1) && near(t.rolled.x, 0, 0.1) && near(t.rolled.y, 0, 0.1), JSON.stringify(t));
  check('a slow turn is no swing', t.slow === null, JSON.stringify(t.slow));
  // The clock runs backwards against alpha, so what goes up is a turn to the left.
  check('swings to all four sides are told once, with their way', way(t.r, -1, 0) && way(t.l, 1, 0) && way(t.u, 0, -1) && way(t.d, 0, 1), JSON.stringify(t));
  check('drawing back and swinging are two', t.back[0]?.x < -0.7 && t.back[1]?.x > 0.7, JSON.stringify(t.back));
  for (const [phone, s] of [['Android', 1], ['an iPhone', -1]]) {
    // Lifted, lowered, moved aside and stabbed forward without turning it at all: pushed off and stopped again.
    const g = await p.evaluate(async (s) => {
      const m = await begin(0, 0, 0), rest = (ms) => new Promise((f) => setTimeout(f, ms)), out = {};
      const go = async (way, top, ms) => {
        let told = [];
        for (const from = performance.now(); ;) {
          const t = performance.now() - from, a = t < ms ? (top * Math.PI / (ms / 1000)) * Math.sin((2 * Math.PI * t) / ms) : 0, v = way.map((w) => w * a * s);
          lean(0, 0, 0); shove({ x: v[0], y: v[1], z: v[2] }, { x: v[0], y: v[1], z: v[2] + 9.8 * s });
          const w = m.swung(); if (w) told.push(w);
          if (t > ms + 900) return told;
          await rest(12);
        }
      };
      out.none = await go([0, 0, 0], 0, 100);
      out.up = await go([0, 0, 1], 2, 350); out.down = await go([0, 0, -1], 2, 350); out.right = await go([1, 0, 0], 2.5, 350);
      out.slow = await go([0, 0, 1], 0.6, 900); out.stab = await go([0, 1, 0], 2.5, 350);
      m.shut(); return out;
    }, s);
    const one = (a, x, y) => a.length === 1 && near(a[0].x, x, 0.1) && near(a[0].y, y, 0.1);
    check(`moving the hand without turning it is a swing on ${phone}`, one(g.up, 0, -1) && one(g.down, 0, 1) && one(g.right, 1, 0), JSON.stringify(g));
    check(`a slow lift or a stab is none on ${phone}`, !g.none.length && !g.slow.length && !g.stab.length, JSON.stringify(g));
  }
  check('up and down less is enough than to the sides', t.weak[0]?.y < -0.9 && t.weak[1] === null, JSON.stringify(t.weak));
  check('going back after a swing is none', t.home[0]?.y < -0.9 && t.home[1] === null, JSON.stringify(t.home));
  // Its fastest moment is in the middle.
  check('a swing is told while it slows down, with its speed', t.l && t.l.k < 0.95 && t.l.speed > 550 && t.l.speed < 1000 && t.l.ago < 80, JSON.stringify(t.l));
  check('past upright, up is still up and down still down, told once', t.over.slice(0, 3).every((s) => way(s, 0, -1)) && way(t.over[3], 0, 1) && near(t.past.x, 0, 1) && near(t.past.y, -110, 1), JSON.stringify([t.over, t.past]));
  check('held upright, swinging forward is down', near(t.zero.x, 0, 0.1) && near(t.zero.y, 0, 0.1) && way(t.f, 0, 1) && t.shut === null, JSON.stringify(t.f));
}
for (const [phone, s] of [['Android', 1], ['an iPhone, where all signs are the other way', -1]]) {
  const t = await p.evaluate(async (s) => {
    const m = await begin(0, 0), v = (x, y, z) => ({ x: s * x, y: s * y, z: s * z }), out = {};
    shove(v(0, 0, 0), v(0, 0, 9.8));
    shove(v(5, 2, 0), v(5, 2, 9.8)); out.push = { ...m.push };
    shove(v(20, 0, 0), v(20, 0, 9.8)); out.one = m.shaken();
    shove(v(-20, 0, 0), v(-20, 0, 9.8)); out.two = m.shaken(); out.again = m.shaken();
    m.shut();
    return out;
  }, s);
  check(`pushes and shaking on ${phone}`, near(t.push.x, 5, 0.01) && near(t.push.y, -2, 0.01) && !t.one && t.two && !t.again, JSON.stringify(t));
}
{
  const t = await p.evaluate(async () => {
    const m = new Motion(), o = m.open(), g = (x, z) => shove(null, { x, y: 0, z });
    for (let i = 0; i < 30; i++) { g(0, 9.8); await new Promise((f) => setTimeout(f, 16)); }
    await o;
    // The right edge down lifts the left one.
    for (let i = 0; i < 40; i++) g(-3.3, 9.2);
    const x = m.tilt.x; m.shut(); return x;
  });
  check('without a gyroscope, gravity alone still tells the tilt', near(t, 0.76, 0.1), String(t));
}
{
  const t = await p.evaluate(async () => {
    let n = 0;
    const answer = (s) => { DeviceOrientationEvent.requestPermission = DeviceMotionEvent.requestPermission = async () => { n++; return s; }; };
    answer('denied'); const no = await why(new Motion().open()), asked = n;
    answer('granted'); const m = await begin(0, 0), yes = m.live;
    const wait = new Motion(), o = why(wait.open()); await new Promise((f) => setTimeout(f, 20)); wait.shut(); const shut = [await o, wait.live];
    m.shut(); delete DeviceOrientationEvent.requestPermission; delete DeviceMotionEvent.requestPermission;
    return { no, asked, yes, shut };
  });
  check('a player who is asked can say no, or yes', t.no === 'denied' && t.asked === 2 && t.yes, JSON.stringify(t));
  check('shut while it waits, it stays shut', t.shut.join() === 'open,false', JSON.stringify(t));
}

// ---- the microphone ----
{
  const t = await p.evaluate(async () => {
    const m = (window.mic = new Mic()), before = [m.live, m.level, m.pitch()];
    await m.open();
    return { before, live: m.live, names: (await m.mics()).length };
  });
  const heard = await p.waitForFunction(() => { const f = mic.pitch(); return f && { f, level: mic.level }; }, null, { timeout: 5000 }).then((h) => h.jsonValue(), () => null);
  check('closed, the microphone hears nothing', !t.before[0] && !t.before[1] && t.before[2] === null);
  check('open, it hears how loud and how high somebody hums', t.live && t.names > 0 && heard && near(heard.f, 220, 3) && heard.level > 0.3 && heard.level < 1, JSON.stringify([t, heard]));
  const shut = await p.evaluate(() => { const s = mic.stream; mic.shut(); return [mic.live, mic.level, mic.stream, s.getTracks()[0].readyState].join(); });
  check('shut, it lets go of it', shut === 'false,0,,ended', shut);
  const gone = await p.evaluate(async () => { let n = 0; const m = new Mic(() => n++); await m.open(); m.stream.getTracks()[0].dispatchEvent(new Event('ended')); return [n, m.live].join(); });
  check('the game learns when it is pulled out', gone === '1,false', gone);
  check('one that is not there is none', (await p.evaluate(() => why(new Mic().open('nothing')))) === 'none');
}

// ---- the camera ----
{
  await p.evaluate(async () => { window.cam = new Webcam(); await cam.open(); });
  const t = await p.evaluate(async () => {
    const seen = [];
    for (let i = 0; i < 90; i++) { await new Promise(requestAnimationFrame); cam.look(4 / 3); const w = cam.where(); if (w) seen.push({ ...w, right: cam.stir(0.5, 0, 0.5, 1), left: cam.stir(0, 0, 0.5, 1) }); }
    const g = Object.assign(document.createElement('canvas'), { width: 64, height: 48 }).getContext('2d'), bright = (x) => g.getImageData(x, 24, 1, 1).data[1] > 128;
    const row = () => { g.clearRect(0, 0, 64, 48); cam.draw(g, 0, 0, 64, 48); return [...Array(64).keys()].filter(bright); };
    const mirror = row(); cam.mirrored = false; const plain = row(); cam.mirrored = true;
    return { live: cam.live, seen: seen.length, w: seen[seen.length >> 1], mirror, plain, size: [cam.video.videoWidth, cam.video.videoHeight], names: (await cam.cams()).length };
  });
  check('the camera is drawn as in a mirror', t.live && t.names > 0 && t.mirror.length > 5 && Math.min(...t.mirror) > 32 && Math.max(...t.plain) < 32, JSON.stringify(t));
  check('what moves is found where it is seen', t.seen > 5 && t.w.x > 0.6 && near(t.w.y, 0.5, 0.05) && t.w.right > 0 && t.w.left === 0, JSON.stringify(t));
  const wide = await p.evaluate(async () => { let n = 0; for (let i = 0; i < 40; i++) { await new Promise(requestAnimationFrame); cam.look(1 / 3); n = Math.max(n, cam.stir()); } return n; });
  check('what is cut off on the screen does not count', wide === 0, String(wide));
  const shut = await p.evaluate(() => { const s = cam.video.srcObject; cam.shut(); return [cam.live, cam.stir(), cam.where(), s.getTracks()[0].readyState].join(); });
  check('shut, its light goes out', shut === 'false,0,,ended', shut);
}
{
  const q = await visit([]);
  check('a player who says no is no mistake of the game', (await q.evaluate(async () => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('', 'NotAllowedError')); return [await why(new Mic().open()), await why(new Webcam().open()), await why(new Motion().open())].join(); })) === 'denied,denied,denied');
  const http = await visit([], 'http://game.test/');
  check('without https there is nothing to ask', (await http.evaluate(async () => (await Promise.all([new Mic(), new Webcam(), new Motion()].map((s) => why(s.open())))).join())) === 'unsupported,unsupported,unsupported');
}
{
  // Another tab or app in front: nothing listens and nothing looks, and it is all back afterwards.
  const q = await visit();
  await q.evaluate(async () => {
    window.hide = (on) => { Object.defineProperty(document, 'hidden', { configurable: true, value: on }); document.dispatchEvent(new Event('visibilitychange')); };
    window.lost = []; window.mic = new Mic(() => lost.push('mic')); window.cam = new Webcam(() => lost.push('cam'));
    await mic.open(); await cam.open({ back: true }); cam.mirrored = true;
  });
  const until = (f) => q.waitForFunction(f, null, { timeout: 5000 }).then(() => true, () => false);
  check('both are open', await until(() => mic.level > 0.3 && cam.live));
  const off = await q.evaluate(() => { const t = [mic.stream, cam.video.srcObject].map((s) => s.getTracks()[0]); hide(true); return [...t.map((t) => t.readyState), mic.live, cam.live, mic.level, mic.stream, cam.video.srcObject].join(); });
  check('out of sight the microphone and the camera are closed', off === 'ended,ended,false,false,0,,', off);
  check('and the sound card of the microphone rests', await until(() => mic.c.state === 'suspended'));
  await q.evaluate(() => hide(false));
  check('back, they are opened again as they were', await until(() => mic.level > 0.3 && cam.live && !cam.video.paused) && await q.evaluate(() => cam.mirrored && !lost.length));
  await q.evaluate(() => { for (let i = 0; i < 5; i++) { hide(true); hide(false); } hide(true); }); await q.waitForTimeout(500);
  check('there and back in haste, it ends as it should', !(await q.evaluate(() => mic.live || cam.live || mic.stream || cam.held.stream)));
  await q.evaluate(() => { mic.shut(); hide(false); });
  check('what was shut meanwhile stays shut', await until(() => cam.live) && await q.evaluate(() => !mic.live && !mic.stream && !mic.c));
  check('one that stays is left alone', await q.evaluate(async () => { cam.stays = true; const s = cam.video.srcObject; hide(true); await new Promise((f) => setTimeout(f, 100)); const ok = cam.live && cam.video.srcObject === s; hide(false); return ok && cam.video.srcObject === s; }));
  const late = await q.evaluate(async () => { const o = mic.open(); hide(true); await o; await new Promise((f) => setTimeout(f, 50)); return [mic.live, mic.stream].join(); });
  check('opened just as the page went away, it waits too', late === 'false,', late);
  check('one that cannot be had again is lost, and it says so once', await q.evaluate(async () => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('', 'NotReadableError')); hide(false); await new Promise((f) => setTimeout(f, 50)); hide(true); hide(false); await new Promise((f) => setTimeout(f, 50)); return lost.join(); }) === 'mic');
}
check('nothing went wrong', !errors.length, errors.join(' | '));
await browser.close();
rmSync(dir, { recursive: true });
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
