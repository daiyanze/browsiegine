// Playing together: how states are sent, then the sample for two in a browser, without a service,
// and with the real one when `services/meet` is installed. `parts` runs only what needs no browser, `chat` only the chat, `voice` only the talk,
// `server` only a round on a server.
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import jsqr from 'jsqr';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra === '' ? '' : `  ${extra}`}`); };
const load = async (f) => import('data:text/javascript;base64,' + Buffer.from((await build({ entryPoints: [f], bundle: true, format: 'esm', write: false })).outputFiles[0].contents).toString('base64'));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const { copy, diff, patch, blend, swap, carry, ahead } = await load('src/lan/patch.ts');
{
  let n = 7;
  const rnd = (k) => { n = (n * 48271) % 2147483647; return n % k; };
  const any = (d) => { const k = rnd(d > 3 ? 4 : 7); return k === 0 ? rnd(1000) / 8 : k === 1 ? 'text' + rnd(5) : k === 2 ? null : k === 3 ? !!rnd(2) : k < 6 ? Object.fromEntries(Array.from({ length: rnd(5) }, () => ['k' + rnd(6), any(d + 1)])) : Array.from({ length: rnd(5) }, () => any(d + 1)); };
  const change = (v, d = 0) => { if (rnd(4) === 0) return any(d); if (Array.isArray(v)) { const o = v.map((x) => (rnd(3) ? x : change(x, d + 1))); if (rnd(3) === 0) o.splice(rnd(o.length + 1), rnd(2), any(d)); return o; } if (v && typeof v === 'object') { const o = { ...v }; for (const k in o) if (!rnd(3)) o[k] = change(o[k], d + 1); else if (!rnd(5)) delete o[k]; if (!rnd(3)) o['k' + rnd(9)] = any(d); return o; } return v; };
  const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
  let bad = 0, v = any(0);
  for (let i = 0; i < 5000; i++) {
    const w = copy(change(v)), was = JSON.stringify(v), d = JSON.parse(JSON.stringify({ d: diff(v, w) })).d;
    if (!same(sorted(patch(v, d)), sorted(w)) || JSON.stringify(v) !== was) bad++;
    v = i % 40 ? w : any(0);
  }
  check('a change turns the old state into the new one', bad === 0, `${bad} of 5000 wrong`);
  check('what did not change is not sent', diff({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }) === undefined && same(diff({ a: 1, b: { c: 1, d: 2 } }, { a: 1, b: { c: 1, d: 3 } }), { b: { d: 3 } }));
  check('a change cannot reach into the page', (patch({}, JSON.parse('{"__proto__":{"bad":1}}')), {}.bad === undefined));
  const mid = blend({ l: [{ id: 1, x: 0, n: 1 }, { id: 2, x: 10, a: 3 }] }, { l: [{ id: 2, x: 20, a: -3 }, { id: 3, x: 5 }] }, 0.5, { glide: ['x'], turn: ['a'] }).l;
  check('things glide by their id, angles the short way, the rest jumps', mid[0].x === 15 && Math.abs(Math.abs(mid[0].a) - Math.PI) < 0.01 && mid[1].x === 5);
  const old = { a: [{ p: 1 }, { p: 2 }], b: { c: 3 } }, now = swap(old, old.a[1], { p: 9 });
  check('one part is swapped, and the old state stays', same(now, { a: [{ p: 1 }, { p: 9 }], b: { c: 3 } }) && old.a[1].p === 2 && now.b === old.b);
  check('what is left of a way over', same(carry({ x: 10, n: 1, at: { x: 5 } }, { x: 4, n: 7, at: { x: 900 } }, { x: 0, n: 1, at: { x: 0 } }, 0.5, { glide: ['x'], leap: 100 }), { x: 12, n: 1, at: { x: 5 } }));
  const at = (x, a = 0) => ({ l: [{ id: 1, x, a }] }), on = (...x) => ahead(at(x[2]), at(x[1]), at(x[0]), 1, 1, 2, { glide: ['x'] }).l[0].x;
  check('what moves goes on for a moment, but not after a start, a bounce or a leap', on(0, 5, 10) === 20 && on(0, 0, 10) === 10 && on(0, 10, 5) === 5 && on(0, 1, 900) === 902);
  check('and an angle goes the short way round', Math.abs(ahead(at(0, -3.1), at(0, 3.1), at(0, 3.0), 1, 1, 1, { turn: ['a'] }).l[0].a + 3.0168) < 0.001);
  check('a leap is not a glide', blend({ x: 0 }, { x: 900 }, 0.5, { glide: ['x'], leap: 100 }).x === 900);
}
{
  const { isLocal } = await load('src/lan/peer.ts');
  const yes = ['192.168.1.4', '10.0.0.1', '172.20.1.1', '169.254.3.3', 'fd00::1', 'fe80::1%en0', 'ab-12.local', '::1'];
  const no = ['8.8.8.8', '172.32.0.1', '100.64.0.1', '2001:db8::1', 'example.com', '', '192.168.1.4.example.com', '1.10.0.0.1'];
  check('only local addresses are local', yes.every(isLocal) && !no.some(isLocal), [...yes.filter((a) => !isLocal(a)), ...no.filter(isLocal)].join());
}
{
  const { qr } = await load('src/lan/qr.ts');
  const bad = [];
  for (let n = 1; n <= 213; n += n < 20 ? 1 : 7) {
    const text = `https://example.com/play.html#K7QM${'x'.repeat(250)}`.slice(0, n);
    const cells = qr(text), k = 4, size = (cells.length + 8) * k, data = new Uint8ClampedArray(size * size * 4).fill(255);
    cells.forEach((row, y) => row.forEach((on, x) => { if (on) for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { const p = (((y + 4) * k + i) * size + (x + 4) * k + j) * 4; data[p] = data[p + 1] = data[p + 2] = 0; } }));
    if (jsqr(data, size, size)?.data !== text) bad.push(n);
  }
  check('codes can be read, up to 213 bytes', !bad.length, bad.join());
  let threw = false; try { qr('x'.repeat(214)); } catch { threw = true; }
  check('and longer ones are refused', threw);
}
/** Runs in the page: how loud the others come out of the loudspeaker. */
function ears() {
  // The sounds of the game have a loudspeaker of their own. Here only what the talk sends to its own counts.
  const ears = new WeakMap();
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to instanceof AudioDestinationNode) { if (!ears.has(this.context)) ears.set(this.context, new AnalyserNode(this.context, { fftSize: 32768 })); connect.call(this, ears.get(this.context)); }
    return connect.call(this, to, ...rest);
  };
  const d = new Float32Array(32768);
  const top = (ear, by = 1) => { ear.getFloatTimeDomainData(d); let t = 0; for (const v of d) t = Math.max(t, Math.abs(v)); return t * by; };
  /** The loudest moment of the next second and a half, by way of the page or of an element. */
  window.loudest = async () => {
    let t = 0;
    await new Promise((r) => setTimeout(r, 800));
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r, 500));
      const v = duo().voice();
      if (ears.has(v.c)) t = Math.max(t, top(ears.get(v.c)));
      for (const o of v.others.values()) { const s = o.call?.sound; if (s && !s.el.muted && !s.el.paused) t = Math.max(t, top(s.long, s.el.volume)); }
    }
    return t;
  };
}
/** Two in one room, and one elsewhere. Each has a voice of its own, and the two also hear each other through the air. */
async function room(browser, at) {
  const context = await browser.newContext({ locale: 'en-US' });
  const errors = [];
  await context.addInitScript(ears);
  await context.addInitScript(() => {
    /** Something like talking, always the same for one number: sounds of changing pitch, with hisses between. */
    const talk = (c, seed) => {
      let n = seed * 7919;
      const rnd = () => (n = (n * 48271) % 2147483647) / 2147483647;
      const b = c.createBuffer(1, c.sampleRate * 9, c.sampleRate), d = b.getChannelData(0);
      for (let i = 0, k = 0; i < d.length;) {
        const long = (0.06 + rnd() * 0.16) * c.sampleRate, hiss = rnd() < 0.3, f = 90 + rnd() * 160, bend = (rnd() - 0.5) * 60, tones = Array.from({ length: 14 }, () => rnd());
        for (let j = 0; j < long && i < d.length; j++, i++) {
          k += ((f + (bend * j) / long) * 2 * Math.PI) / c.sampleRate;
          let v = 0;
          if (hiss) v = rnd() - 0.5; else tones.forEach((t, h) => { v += (t * Math.sin(k * (h + 1))) / 4; });
          d[i] = v * 0.3 * Math.sin((Math.PI * j) / long);
        }
      }
      return b;
    };
    // `hear` says how loud each voice is at this microphone.
    window.air = {};
    navigator.mediaDevices.getUserMedia = async () => {
      const c = new AudioContext(), out = c.createMediaStreamDestination();
      await c.resume();
      for (const [seed, loud] of Object.entries(window.hear)) {
        const s = c.createBufferSource(), g = (window.air[seed] = c.createGain());
        s.buffer = talk(c, +seed); s.loop = true; g.gain.value = loud;
        s.connect(g).connect(out);
        // By the clock, so that all pages say the same at the same time.
        s.start(0, (Date.now() / 1000) % 9);
      }
      return out.stream;
    };
  });
  const open = async (hear, hash = '') => { const p = await context.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`${at}?meet=tabs${hash}`); await p.evaluate((h) => { window.hear = h; }, hear); return p; };
  const host = await open({ 1: 1, 2: 0.2 });
  await host.click('#open');
  await host.waitForSelector('body[data-at=lobby]');
  const code = await host.locator('#code').textContent();
  const all = [host];
  for (const hear of [{ 2: 1, 1: 0.2 }, { 3: 1 }]) { const p = await open(hear, '#' + code); await p.click('#join button'); await p.waitForSelector('body[data-at=lobby]', { timeout: 15000 }); all.push(p); }
  const [, near, far] = all;
  for (const p of all) { await p.click('#talk'); await p.click('#mic'); }
  const sees = (p) => p.evaluate(() => duo().voice().speakers.filter((s) => s.beside).map((s) => s.id).join());
  const ok = await Promise.all([[host, '1'], [near, '0']].map(([p, id]) => p.waitForFunction((id) => duo().voice().speakers.filter((s) => s.beside).map((s) => s.id).join() === id, id, { timeout: 15000 }).then(() => true, () => false)));
  await host.waitForTimeout(6000);
  const seen = await Promise.all(all.map(sees));
  check('voice: two in one room notice it, and nobody takes the third for a neighbour', ok.every(Boolean) && seen.join('/') === '1/0/', seen.join('/'));
  // What each hears: alone the neighbour's loudspeaker must stay silent.
  const on = (p) => p.evaluate(() => [...duo().voice().others.values()].map((o) => (!o.call.sound.el.muted || o.gain.gain.value > 0 ? 1 : 0)).join());
  check('voice: they are not played to each other, but the third is, and hears both', (await Promise.all(all.map(on))).join('/') === '0,1/0,1/1,1', (await Promise.all(all.map(on))).join('/'));
  const loudness = (p, v) => p.waitForFunction((v) => [...duo().voice().others.values()].every((o) => o.call.sound.el.volume === v), v, { timeout: 8000 }).then(() => true, () => false);
  const softer = await loudness(far, 0.5);
  await far.click('#mic');
  check('voice: the others are softer while one talks, and as before after that', softer && await loudness(far, 1));
  await near.check('#doubled');
  check('voice: with headphones they can be', await on(near) === '1,1');
  await near.uncheck('#doubled');
  // One goes to another room.
  await host.evaluate(() => { window.air[2].gain.value = 0; });
  await near.evaluate(() => { window.air[1].gain.value = 0; });
  const apart = await Promise.all([host, near].map((p) => p.waitForFunction(() => !duo().voice().speakers.some((s) => s.beside), null, { timeout: 30000 }).then(() => true, () => false)));
  check('voice: and once they are apart again, they are played', apart.every(Boolean) && await on(near) === '1,1');
  check('voice: no errors in one room', !errors.length, errors.join(' | '));
  await context.close();
}
/** A phone changes what its microphone hears so much that talking shows nothing. The tune has to do. */
async function tunes(browser, at) {
  const context = await browser.newContext({ locale: 'en-US' });
  const errors = [];
  await context.addInitScript(() => {
    // The air: what one page plays itself comes to the microphones of the others, each as loud as they say.
    const air = new BroadcastChannel('air'), connect = AudioNode.prototype.connect;
    window.played = 0;
    AudioNode.prototype.connect = function (to, ...rest) {
      if (to instanceof AudioDestinationNode && this instanceof AudioBufferSourceNode && window.duo?.().voice()?.c === this.context) { window.played++; const d = this.buffer.getChannelData(0), rate = this.context.sampleRate; setTimeout(() => air.postMessage({ from: duo().me, d, rate }), 300); }
      return connect.call(this, to, ...rest);
    };
    navigator.mediaDevices.getUserMedia = async () => {
      const c = new AudioContext(), out = c.createMediaStreamDestination();
      await c.resume();
      // Somebody else talks here the whole time.
      const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), x = b.getChannelData(0), o = c.createBufferSource();
      for (let i = 0; i < x.length; i++) x[i] = (Math.random() - 0.5) * 0.2;
      o.buffer = b; o.loop = true; o.connect(out); o.start();
      air.onmessage = ({ data: { from, d, rate } }) => {
        const loud = window.hear[from];
        if (!loud) return;
        const b = c.createBuffer(1, d.length, rate), s = c.createBufferSource(), g = c.createGain();
        b.copyToChannel(d, 0); s.buffer = b; g.gain.value = loud; s.connect(g).connect(out); s.start();
      };
      return out.stream;
    };
  });
  const open = async (hear, hash = '') => { const p = await context.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`${at}?meet=tabs${hash}`); await p.evaluate((h) => { window.hear = h; }, hear); return p; };
  const host = await open({ 1: 0.3 });
  await host.click('#open');
  await host.waitForSelector('body[data-at=lobby]');
  const code = await host.locator('#code').textContent(), all = [host];
  for (const hear of [{ 0: 0.3 }, {}]) { const p = await open(hear, '#' + code); await p.click('#join button'); await p.waitForSelector('body[data-at=lobby]', { timeout: 15000 }); all.push(p); }
  const [, near, far] = all;
  const sees = (p, want) => p.waitForFunction((want) => duo().voice().speakers.filter((s) => s.beside).map((s) => s.id).join() === want, want, { timeout: 15000 }).then(() => true, () => false);
  const rang = (p, n) => p.waitForFunction((n) => window.played >= n && !duo().voice().hark && performance.now() > duo().voice().ringing, n, { timeout: 15000 }).then(() => true, () => false);
  for (const p of all) await p.click('#talk');
  // Those who open it at nearly the same moment both play.
  const alone = (p) => p.waitForFunction(() => duo().voice().live && performance.now() - duo().voice().opened > 2000);
  await host.click('#mic'); await alone(host);
  await near.click('#mic');
  check('voice: a tune shows at once who is in the same room', (await Promise.all([sees(host, '1'), sees(near, '0')])).every(Boolean));
  await alone(near);
  await far.click('#mic');
  await rang(far, 1);
  await far.waitForTimeout(3000);
  check('voice: and who is not', (await Promise.all([sees(host, '1'), sees(near, '0'), sees(far, '')])).every(Boolean));
  const count = await Promise.all(all.map((p) => p.evaluate(() => window.played)));
  check('voice: only who opens the microphone after another one plays it', count.join() === '0,1,1', count.join());
  check('voice: and then everybody else is heard again', await far.evaluate(() => [...duo().voice().others.values()].every((o) => !o.call.sound.el.muted)));
  // What a player says counts more, on both devices.
  const say = (p, id) => p.click(`#voices [data-id="${id}"] button:last-child`);
  await say(far, 0);
  check('voice: a player can say who is in the same room, for both', (await Promise.all([sees(far, '0'), sees(host, '1,2')])).every(Boolean));
  await say(host, 2); await say(near, 0);
  check('voice: and who is not', (await Promise.all([sees(far, ''), sees(host, ''), sees(near, '')])).every(Boolean));
  check('voice: no errors with tunes', !errors.length, errors.join(' | '));
  await context.close();
}
/** Three who talk. The microphone is a made up one that beeps, and what counts is what comes out of the loudspeaker. */
async function talk(browser, at) {
  const context = await browser.newContext({ locale: 'en-US' });
  const errors = [];
  await context.addInitScript(ears);
  const open = async (hash = '') => { const p = await context.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`${at}?meet=tabs${hash}`); return p; };
  const linked = (p, n) => p.waitForFunction((n) => duo().voice()?.speakers.filter((s) => s.linked).length === n, n, { timeout: 15000 });
  const hears = (p) => p.evaluate(() => loudest());
  const set = (p, to) => p.evaluate((to) => { Object.assign(duo().voice(), to); }, to);
  const host = await open();
  await host.click('#open');
  await host.waitForSelector('body[data-at=lobby]');
  const all = [host];
  for (let i = 0; i < 2; i++) { const p = await open('#' + (await host.locator('#code').textContent())); await p.click('#join button'); await p.waitForSelector('body[data-at=lobby]', { timeout: 15000 }); all.push(p); }
  const [, a, b] = all;
  await Promise.all(all.map((p) => linked(p, 2)));
  check('voice: everybody is connected to everybody, without a microphone', await a.evaluate(() => !duo().voice().live));
  check('voice: and it is silent', (await hears(b)) < 0.001);

  // A player who says no still gets to hear the others.
  await b.evaluate(() => { const real = navigator.mediaDevices.getUserMedia; navigator.mediaDevices.getUserMedia = () => { navigator.mediaDevices.getUserMedia = real; return Promise.reject(new DOMException('', 'NotAllowedError')); }; });
  await b.click('#talk'); await b.click('#mic');
  await b.waitForFunction(() => /still hear/.test(document.getElementById('note').textContent));
  await b.click('#talk');
  check('voice: without leave to use the microphone one is told so', await b.evaluate(() => !duo().voice().live));

  await a.click('#talk'); await a.click('#mic');
  await b.waitForFunction(() => duo().voice().speakers.some((s) => s.id === 1 && s.talking), null, { timeout: 8000 });
  check('voice: one opens the microphone, and the others see who talks', await a.waitForFunction(() => duo().voice().talking).then(() => true));
  const [full, atHost, own] = await Promise.all([hears(b), hears(host), hears(a)]);
  check('voice: both others hear it, and the own voice does not come back', full > 0.02 && atHost > 0.02 && own < 0.001, [full, atHost, own].map((v) => v.toFixed(3)).join());

  // Only what an element plays is sure to be taken out of the microphone again, so nothing may come by way of the page.
  const ways = (p) => p.evaluate(() => [...duo().voice().others.values()].map((o) => [o.call.sound.el.muted, o.call.sound.el.paused, o.gain.gain.value].join()).join('/'));
  check('voice: the others come out of an element, so that the browser takes away the echo', (await ways(b)) === 'false,false,0/false,false,0', await ways(b));
  check('voice: and the microphone is sent as it is, without a detour', await a.evaluate(() => { const v = duo().voice(), t = v.mic.stream.getTracks()[0]; return [...v.others.values()].every((o) => o.call.pc.getSenders()[0].track === t); }));
  const sent = (p) => p.evaluate(async () => { const pc = [...duo().voice().others.values()][0].call.pc, n = async () => { let n = 0; (await pc.getStats()).forEach((s) => { if (s.type === 'outbound-rtp') n = s.packetsSent; }); return n; }; const was = await n(), at = performance.now(); await new Promise((r) => setTimeout(r, 1000)); return ((await n() - was) * 1000) / (performance.now() - at); });
  const many = await Promise.all([sent(a), sent(host)]);
  check('voice: with three, sound goes out in bits of 10 ms', many.every((n) => n > 80), many.map(Math.round).join());
  await set(b, { volume: 2 });
  const loud = await hears(b);
  check('voice: they can be louder than they came', loud > full * 1.5, loud.toFixed(3));
  // An iPhone does not let a page set how loud an element is.
  await b.evaluate(() => { window.was = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume'); Object.defineProperty(HTMLMediaElement.prototype, 'volume', { configurable: true, get: () => 1, set() {} }); duo().voice().volume = 0.5; });
  const half = await hears(b);
  check('voice: and quieter where an element cannot be', half > full * 0.3 && half < full * 0.7, half.toFixed(3));
  await b.evaluate(() => { Object.defineProperty(HTMLMediaElement.prototype, 'volume', window.was); });

  await set(b, { volume: 0.25 }); await host.evaluate(() => duo().voice().adjust(1, { volume: 0.25 }));
  const [low, one] = await Promise.all([hears(b), hears(host)]);
  check('voice: everybody, or one player, can be turned down', low < full * 0.5 && low > 0.002 && one < atHost * 0.5 && one > 0.002, [low, one].map((v) => v.toFixed(3)).join());
  await set(b, { volume: 1, deaf: true }); await host.evaluate(() => duo().voice().adjust(1, { volume: 1, muted: true }));
  const [deaf, muted] = await Promise.all([hears(b), hears(host)]);
  check('voice: or not heard at all', deaf < 0.001 && muted < 0.001);
  await set(b, { deaf: false }); await host.evaluate(() => duo().voice().adjust(1, { muted: false }));
  await set(a, { gain: 0.25 });
  const soft = await hears(b);
  check('voice: the own microphone can be turned down', soft < full * 0.5 && soft > 0.002, soft.toFixed(3));
  await set(a, { gain: 1 });

  // Another tab or app in front of both: whoever talks goes on, and whoever only listens looks less often for who does.
  const see = (p, hidden) => p.evaluate((hidden) => { Object.defineProperty(document, 'hidden', { configurable: true, value: hidden }); document.dispatchEvent(new Event('visibilitychange')); return duo().voice().each; }, hidden);
  const away = [await see(a, true), await see(b, true)], through = await hears(b);
  check('voice: out of sight the talk goes on', away.join() === '100,1000' && through > 0.02 && await a.evaluate(() => duo().voice().live), `${away} ${through.toFixed(3)}`);
  const again = [await see(a, false), await see(b, false)];
  check('voice: and back, all is as before', again.join() === '100,100' && (await hears(b)) > 0.02, again.join());

  await a.click('#mic');
  await b.waitForFunction(() => duo().voice().speakers.every((s) => !s.mic));
  check('voice: muted, nothing is sent', (await hears(b)) < 0.001);
  await a.keyboard.down('KeyV');
  const held = await hears(b);
  await a.keyboard.up('KeyV');
  check('voice: but it is while the key to talk is held', held > 0.02 && await a.evaluate(() => duo().voice().muted), held.toFixed(3));
  await a.click('#mic');

  await a.selectOption('#channel', '2');
  await Promise.all([linked(a, 0), linked(b, 1), linked(host, 1)]);
  const [left, stays] = await Promise.all([hears(b), hears(host)]);
  check('voice: in another channel nobody hears it, not even the host', left < 0.001 && stays < 0.001);
  await b.evaluate(() => { duo().voice().channel = '2'; });
  await Promise.all([linked(a, 1), linked(b, 1), linked(host, 0)]);
  const [there, apart] = await Promise.all([hears(b), hears(host)]);
  check('voice: whoever follows does, again without the host', there > 0.02 && apart < 0.001, there.toFixed(3));
  // Back and forth faster than anything can connect.
  await b.evaluate(() => { for (const c of ['1', '2', '', '1', '2', '1', '2']) duo().voice().channel = c; });
  await a.evaluate(() => { for (const c of ['1', '2', '1', '2']) duo().voice().channel = c; });
  await Promise.all([linked(a, 1), linked(b, 1), linked(host, 0)]);
  check('voice: hasty changes end in the right place', (await hears(b)) > 0.02);

  // Both kinds of side: the one that calls, and the one that is called.
  for (const [p, id] of [[a, 2], [b, 1]]) {
    const was = await a.evaluate(() => duo().voice().n);
    await p.evaluate((id) => { const v = duo().voice(), o = v.others.get(id); v.broke(o, o.call); }, id);
    await a.waitForFunction((was) => duo().voice().n > was, was);
    await Promise.all([linked(a, 1), linked(b, 1)]);
  }
  check('voice: a broken connection is made again', (await hears(b)) > 0.02);

  await host.click('#begin');
  await a.waitForSelector('body[data-at=play]');
  const round = await hears(b);
  check('voice: it goes on in the round', round > 0.02, round.toFixed(3));
  await b.reload();
  await b.waitForFunction(() => duo().voice() && duo().state, null, { timeout: 15000 });
  await b.click('#talk'); await b.click('#talk');
  await b.evaluate(() => { duo().voice().channel = '2'; });
  await Promise.all([linked(a, 1), linked(b, 1)]);
  const anew = await hears(b);
  check('voice: whoever loads the page anew hears the others again', anew > 0.02, anew.toFixed(3));
  const mic = await a.evaluateHandle(() => duo().voice());
  await a.evaluate(() => { const v = duo().voice(); window.track = v.mic.stream.getTracks()[0]; });
  await host.close();
  await a.waitForFunction(() => duo().room.host, null, { timeout: 10000 });
  await b.click('#talk'); await b.click('#mic');
  // The made up microphones all beep alike, as if they were in one room.
  for (const p of [a, b]) await set(p, { doubled: true });
  await a.waitForFunction(() => duo().voice().speakers.some((s) => s.id === 2 && s.mic));
  const two = await Promise.all([hears(a), hears(b)]);
  check('voice: when the host is gone, the others go on talking', Math.min(...two) > 0.02, two.map((v) => v.toFixed(3)).join());
  await a.evaluate(() => duo().room.leave());
  check('voice: when the room ends, the microphone closes', await a.evaluate((v) => !v.live && window.track.readyState === 'ended', mic));
  check('voice: no errors', !errors.length, errors.join(' | '));
  await context.close();
}
/** Writing in the sample: with keys, with an input method, and on a phone. */
async function write(browser, at) {
  const context = await browser.newContext({ locale: 'en-US' }), errors = [];
  const watch = (p) => { p.on('pageerror', (e) => errors.push(e.message)); return p; };
  const host = watch(await context.newPage());
  await host.goto(`${at}?meet=tabs`);
  await host.click('#open');
  await host.waitForSelector('body[data-at=lobby]');
  const link = `${at}?meet=tabs#${await host.locator('#code').textContent()}`;
  const guest = watch(await context.newPage());
  await guest.goto(link); await guest.click('#join button');
  await guest.waitForSelector('body[data-at=lobby]', { timeout: 15000 });
  const lines = (p) => p.locator('#lines li').allTextContents();
  const reads = (p, text) => p.waitForFunction((t) => document.querySelector('#lines li:last-child')?.textContent === t, text, { timeout: 4000 });
  const typing = (p) => p.locator('#typing').isVisible();

  await guest.keyboard.press('Enter');
  await guest.keyboard.type('<b>hi</b>');
  await guest.keyboard.press('Enter');
  await reads(host, 'Player 2<b>hi</b>');
  check('chat: Enter opens the line and sends it, in the lobby too', !(await typing(guest)) && (await lines(guest)).join() === 'You<b>hi</b>');
  await host.click('#begin');
  await guest.waitForSelector('body[data-at=play]');
  await guest.waitForFunction(() => duo().state);
  const x = (p) => p.evaluate(() => { const { me, state: s } = duo(); return s.players.find((q) => q.id === me).x; });
  const still = async (p) => { const a = await x(p); await p.waitForTimeout(300); return Math.abs((await x(p)) - a) < 1; };
  await guest.keyboard.down('KeyD');
  await guest.waitForTimeout(150);
  await guest.keyboard.press('Enter');
  await guest.waitForTimeout(1200);
  // The wall would stop it as well.
  check('chat: a key that was held is let go', await typing(guest) && await still(guest) && (await x(guest)) < 900, await x(guest));
  await guest.keyboard.up('KeyD');
  const from = await x(guest), n = (await lines(guest)).length;
  for (const k of ['a', 'a', 'd', 'w', 'v', '1', 'Space']) await guest.keyboard.press(k, { delay: 60 });
  check('chat: what is typed does not move the player', Math.abs((await x(guest)) - from) < 1 && (await guest.inputValue('#text')) === 'aadwv1 ' && (await lines(guest)).length === n);
  await guest.keyboard.press('Escape');
  await guest.keyboard.press('Enter');
  check('chat: Escape keeps what was typed', (await guest.inputValue('#text')) === 'aadwv1 ');
  await guest.fill('#text', '');
  const ime = await context.newCDPSession(guest);
  await ime.send('Input.imeSetComposition', { text: 'ni hao', selectionStart: 6, selectionEnd: 6 });
  await ime.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 229 });
  const during = await typing(guest);
  await ime.send('Input.insertText', { text: '你好' });
  // Safari has already ended the composition when this key comes.
  await guest.evaluate(() => document.getElementById('text').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 229, bubbles: true, cancelable: true })));
  check('chat: the Enter that picks a word does not send', during && await typing(guest) && (await lines(guest)).length === n && (await guest.inputValue('#text')) === '你好');
  await guest.click('#whom');
  await guest.keyboard.press('Enter');
  await reads(host, 'Player 2 (channel 1)你好');
  check('chat: the next one does, to the own channel', true);
  await guest.keyboard.press('Enter'); await guest.keyboard.type('draft');
  await guest.mouse.click(300, 400);
  check('chat: a press on the game ends the typing', !(await typing(guest)));
  await guest.keyboard.down('KeyA');
  await guest.waitForTimeout(300);
  await guest.keyboard.up('KeyA');
  check('chat: and then the keys play again', (await x(guest)) < from - 20);
  await host.keyboard.press('Digit2');
  await reads(guest, 'Player 1Wait for me');
  check('chat: a digit says a quick line', true);

  await guest.click('#talk');
  await guest.locator('#voices .plain:first-of-type').click();
  check('chat: who is blocked is gone from the chat and the voice', !(await lines(guest)).some((l) => l.startsWith('Player 1')) && await guest.evaluate(() => duo().voice().speakers[0].muted));
  await host.keyboard.press('Digit1');
  await guest.waitForTimeout(300);
  check('chat: and stays so', !(await lines(guest)).some((l) => l.startsWith('Player 1')));
  await guest.click('#talk');
  await host.close();
  await guest.waitForFunction(() => duo().room.host, null, { timeout: 10000 });
  await guest.click('#leave', { force: true, timeout: 1000 }).catch(() => guest.evaluate(() => { duo().room.leave(); }));
  await context.close();

  const phone = await browser.newContext({ locale: 'zh-CN', viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  const one = watch(await phone.newPage());
  await one.goto(`${at}?meet=tabs`);
  await one.tap('#open');
  await one.waitForSelector('body[data-at=lobby]');
  const two = watch(await phone.newPage());
  await two.goto(`${at}?meet=tabs#${await one.locator('#code').textContent()}`);
  await two.tap('#join button');
  await two.waitForSelector('body[data-at=lobby]', { timeout: 15000 });
  await one.tap('#begin');
  await two.waitForSelector('body[data-at=play]');
  await two.tap('#short'); await two.tap('#quick button');
  await reads(one, '玩家 2集合');
  check('chat: on a phone a quick line takes two taps, and no keyboard', await two.evaluate(() => document.activeElement === document.body || document.activeElement.id !== 'text'));
  await two.tap('#write');
  check('chat: a button opens the line', await two.evaluate(() => document.activeElement.id === 'text'));
  await two.keyboard.type('这边');
  await two.tap('#whom');
  check('chat: other buttons of the form leave the keyboard open', await two.evaluate(() => document.activeElement.id === 'text') && await typing(two));
  if (process.env.SHOTS) await two.screenshot({ path: `${process.env.SHOTS}/phone-typing.png` });
  await two.tap('#typing button:last-child');
  await reads(one, '玩家 2（频道 1）这边');
  check('chat: and so is one to send', !(await typing(two)));
  if (process.env.SHOTS) { await one.tap('#short'); await one.screenshot({ path: `${process.env.SHOTS}/phone.png` }); }
  check('chat: no errors', !errors.length, errors.join(' | '));
  await phone.close();
}
/** The sample on its server, which holds the room and plays nobody. */
async function served(browser) {
  const run = spawn('bun', ['examples/duo/server.mjs', '0', 'STAR'], { stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const at = await new Promise((yes, no) => { let all = ''; run.stdout.on('data', (d) => { all += d; const m = /http:\/\/localhost:\d+\//.exec(all); if (m) yes(m[0]); }); setTimeout(() => no(new Error('the server did not start')), 10000).unref(); });
    const context = await browser.newContext({ locale: 'en-US' }), errors = [];
    const open = async (code = 'STAR') => { const p = await context.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`${at}?meet=server#${code}`); return p; };
    const note = (p, what) => p.waitForFunction((t) => new RegExp(t).test(document.getElementById('note').textContent), what);
    const a = await open(), b = await open(), lost = await open('NOPE');
    check('server: a page cannot open a room of its own', !(await a.locator('#open').isVisible()));
    await lost.click('#join button'); await note(lost, 'no room');
    for (const p of [a, b]) { await p.click('#join button'); await p.waitForSelector('body[data-at=lobby]'); }
    await a.waitForFunction(() => document.querySelectorAll('#seats li').length === 2);
    check('server: nobody is the host, and anybody may begin', !/host/.test(await a.locator('#seats').textContent()) && await a.locator('#begin').isEnabled() && await b.locator('#begin').isEnabled());
    await b.click('#begin');
    for (const p of [a, b]) await p.waitForFunction(() => duo().state?.players.length === 2);
    const x = (p) => p.evaluate(() => duo().state.players.map((q) => q.x)), was = await x(b);
    await a.keyboard.down('KeyD');
    await b.waitForFunction((x) => duo().state.players[0].x > x + 150, was[0], { timeout: 5000 });
    await a.keyboard.up('KeyD');
    check('server: what one does is seen by the other', Math.abs((await x(a))[1] - was[1]) < 1);
    await a.reload();
    await a.waitForFunction(() => duo().state?.players[0].x > 0 && duo().me === 0, null, { timeout: 10000 });
    check('server: whose page was loaded anew is back in the round', (await x(a))[0] > was[0] + 100);
    await a.evaluate(() => duo().room.leave()); await b.waitForFunction(() => duo().room.seats.length === 1);
    await b.waitForFunction(() => document.getElementById('hold').hidden);
    check('server: the round goes on without whoever left', true);
    run.kill(); await b.waitForFunction(() => /Trying to come back/.test(document.getElementById('note').textContent));
    check('server: when it is gone, the page looks for it', true);
    check('server: no errors', !errors.length, errors.join(' | '));
    await context.close();
  } finally { run.kill(); }
}
if (process.argv[2] !== 'parts') {
  const real = existsSync('services/meet/node_modules/.bin/wrangler');
  const html = readFileSync('examples/duo/out/index.html');
  const server = createServer((_, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const at = `http://localhost:${server.address().port}/`;
  const service = real && spawn('node_modules/.bin/wrangler', ['dev', '--ip', '127.0.0.1', '--port', '8799'], { cwd: 'services/meet', stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (service) await new Promise((yes, no) => { service.stdout.on('data', (d) => /Ready on/.test(d) && yes()); setTimeout(() => no(new Error('the service did not start')), 40000).unref(); });
  else console.log('SKIP  services/meet is not installed');
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  try {
    if (process.argv[2] === 'voice') { await talk(browser, at); await room(browser, at); await tunes(browser, at); throw null; }
    if (process.argv[2] === 'room') { await room(browser, at); throw null; }
    if (process.argv[2] === 'tunes') { await tunes(browser, at); throw null; }
    if (process.argv[2] === 'chat') { await write(browser, at); throw null; }
    await served(browser);
    if (process.argv[2] === 'server') throw null;
    for (const [how, where] of [['tabs', 'tabs'], ...(real ? [['service', 'http://127.0.0.1:8799']] : [])]) {
      const context = await browser.newContext({ locale: 'en-US' });
      const errors = [];
      const open = async (hash = '') => { const p = await context.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`${at}?meet=${encodeURIComponent(where)}${hash}`); return p; };
      const text = (p, id) => p.locator('#' + id).textContent();
      const host = await open();
      await host.click('#open');
      await host.waitForSelector('body[data-at=lobby]');
      const code = await text(host, 'code');
      check(`${how}: a room has a code`, /^[A-Z0-9]{4}$/.test(code), code);
      const lost = await open();
      await lost.fill('#typed', 'zz9z'); await lost.click('#join button');
      await lost.waitForFunction(() => /no room/.test(document.getElementById('note').textContent));
      check(`${how}: a wrong code is told apart`, true);
      const guest = await open('#' + code);
      await guest.click('#join button');
      await guest.waitForSelector('body[data-at=lobby]', { timeout: 15000 });
      await host.waitForFunction(() => document.querySelectorAll('#seats li').length === 2);
      await lost.fill('#typed', code.toLowerCase()); await lost.click('#join button');
      await lost.waitForSelector('body[data-at=lobby]', { timeout: 15000 });
      check(`${how}: two came in, everybody sees everybody`, (await Promise.all([host, guest, lost].map((p) => p.locator('#seats li').count()))).join() === '3,3,3');
      await lost.click('#leave');
      await host.waitForFunction(() => document.querySelectorAll('#seats li').length === 2);
      check(`${how}: and one left again`, await guest.locator('#seats li').count() === 2);
      await host.click('#begin');
      await guest.waitForSelector('body[data-at=play]');
      const own = (p) => p.evaluate(() => { const { me, state: s } = duo(), q = s?.players.find((q) => q.id === me); return q && { ...q, stars: s.stars, all: s.players.map((q) => q.score).join() }; });
      const read = async (p) => (await own(p)).all;
      await guest.waitForFunction(() => duo().state);
      const before = await own(guest);
      await guest.keyboard.down('KeyD');
      await guest.waitForFunction((x) => { const { me, state: s } = duo(); return s.players.find((q) => q.id === me).x > x + 150; }, before.x, { timeout: 5000 });
      check(`${how}: what a guest does moves its own player, on its own screen`, true);
      await guest.keyboard.up('KeyD');
      const late = await open('#' + code);
      await late.click('#join button');
      await late.waitForFunction(() => /no room|begun/.test(document.getElementById('note').textContent), null, { timeout: 15000 });
      check(`${how}: nobody comes in after the beginning`, true);
      // Each goes for the nearest star until it has one. What it sees is `late`, so it looks ahead by as much.
      const hunt = async (p, late) => {
        let held = [];
        for (let i = 0; i < 200; i++) {
          const q = await own(p);
          if (q.score) break;
          const t = q.stars.map((t) => [t.x - q.x - q.vx * late, t.y - q.y - q.vy * late]).sort((a, b) => Math.hypot(...a) - Math.hypot(...b))[0];
          const now = [Math.abs(t[0]) > 12 && (t[0] > 0 ? 'KeyD' : 'KeyA'), Math.abs(t[1]) > 12 && (t[1] > 0 ? 'KeyS' : 'KeyW')].filter(Boolean);
          for (const k of held) if (!now.includes(k)) await p.keyboard.up(k);
          for (const k of now) if (!held.includes(k)) await p.keyboard.down(k);
          held = now;
          await p.waitForTimeout(25);
        }
        for (const k of held) await p.keyboard.up(k);
      };
      await Promise.all([hunt(host, 0.08), hunt(guest, 0.08)]);
      await host.waitForTimeout(400);
      check(`${how}: both have a star, and see the same score`, /^[1-9]\d*,[1-9]/.test(await read(host)) && (await read(host)) === (await read(guest)), `${await read(host)} and ${await read(guest)}`);
      const back = async (p, id, score) => {
        await p.reload();
        await p.waitForFunction((id) => duo().me === id && duo().room.linked && duo().state, id, { timeout: 15000 });
        await p.waitForTimeout(300);
        return (await read(p)) === score && await p.locator('body').getAttribute('data-at') === 'play';
      };
      check(`${how}: a guest who loads the page anew is back in the round, with its score`, await back(guest, 1, await read(host)), await read(guest));
      check(`${how}: and the host is told`, await host.waitForFunction(() => /Player 2 is back/.test(document.getElementById('note').textContent), null, { timeout: 3000 }).then(() => true, () => false));
      await guest.evaluate(() => { for (const l of duo().room.links.values()) l.peer.pc.close(); });
      await guest.waitForFunction(() => /Trying to come back/.test(document.getElementById('hold').textContent) && !document.getElementById('hold').hidden, null, { timeout: 9000 });
      await guest.waitForFunction(() => duo().room.linked && document.getElementById('hold').hidden, null, { timeout: 9000 });
      check(`${how}: and so is one whose connection broke`, (await read(guest)) === (await read(host)) && await host.evaluate(() => duo().room.host && !duo().room.seats[1].gone));
      // The host shows something else for a while: the guest goes on with the round, and the old host finds its place in it.
      const see = (p, state) => p.evaluate((state) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state }); document.dispatchEvent(new Event('visibilitychange')); }, state);
      const leads = (p) => p.waitForFunction(() => duo().room.host, null, { timeout: 12000 });
      const score = await read(guest);
      await see(host, 'hidden');
      await leads(guest);
      await see(host, 'visible');
      await host.waitForFunction(() => !duo().room.host && duo().state);
      check(`${how}: while the host is away another one takes over, with the same score`, (await read(guest)) === score && (await read(host)) === score && /You are the host/.test(await text(guest, 'note')), await text(guest, 'note'));
      const x = (await own(host)).x;
      await host.keyboard.down(x > 480 ? 'KeyA' : 'KeyD');
      await guest.waitForFunction((x) => Math.abs(duo().state.players[0].x - x) > 100, x, { timeout: 5000 });
      await host.keyboard.up(x > 480 ? 'KeyA' : 'KeyD');
      check(`${how}: and the old one plays on as a guest`, true);
      // It still slides, and may get a star on the way. The score counts once it stands.
      await guest.waitForFunction(() => { const p = duo().state.players[0]; return Math.hypot(p.vx, p.vy) < 1; }, null, { timeout: 5000 });
      check(`${how}: under the same code the new host is found`, await guest.evaluate((c) => duo().room.code === c, code) && await back(host, 0, await read(guest)));
      // And back again, this time because its page is closed.
      await guest.close();
      await leads(host);
      check(`${how}: when the host leaves, the round goes on`, (await own(host)).all.length > 0 && await host.locator('body').getAttribute('data-at') === 'play');
      check(`${how}: no errors`, !errors.length, errors.join(' | '));
      await context.close();
    }
    await talk(browser, at);
    await room(browser, at);
    await tunes(browser, at);
    await write(browser, at);
  } catch (e) { if (e) check('the sample runs through', false, e.message); }
  finally { await browser.close(); server.close(); if (service) process.kill(-service.pid); }
}
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
