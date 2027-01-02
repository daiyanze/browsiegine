// Stereo with recordings: which one is played, how late, how dull, and that notes still work beside them.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); };
/** Silence of so many seconds as a WAV. */
const wav = (secs) => { const n = secs * 8000, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); return `data:audio/wav;base64,${b.toString('base64')}`; };
const page = `
import { Stereo } from './src';
globalThis.log = [];
const start = AudioBufferSourceNode.prototype.start;
AudioBufferSourceNode.prototype.start = function (t = 0) { log.push({ secs: +this.buffer.duration.toFixed(2), late: t - this.context.currentTime, rate: this.playbackRate.value }); return start.call(this, t); };
const low = AudioContext.prototype.createBiquadFilter;
AudioContext.prototype.createBiquadFilter = function () { return (globalThis.dull = low.call(this)); };
globalThis.s = new Stereo({ gun: [${JSON.stringify(wav(0.3))}, ${JSON.stringify(wav(0.6))}], one: ${JSON.stringify(wav(0.9))}, step: [['hiss', 900, 90, 0.1, 0.5]] }, 0.03);
addEventListener('click', () => s.wake());
`;
const bundle = await build({ stdin: { contents: page, resolveDir: '.', loader: 'ts' }, bundle: true, format: 'iife', write: false });
const browser = await chromium.launch(), tab = await browser.newPage(), wrong = [];
tab.on('pageerror', (e) => wrong.push(e.message));
await tab.setContent('<p>x</p>'); await tab.addScriptTag({ content: bundle.outputFiles[0].text });
await tab.click('p'); await tab.waitForTimeout(400);
const take = (f) => tab.evaluate(`log.length = 0; (${f})(); [...log]`);
const one = await take(() => s.hear('one', { wait: 2, dull: 500, tune: 0.8 }));
check('a recording is played late and slower', one.length === 1 && one[0].secs === 0.9 && Math.abs(one[0].late - 2) < 0.1 && Math.abs(one[0].rate - 0.8) < 0.01, JSON.stringify(one));
check('and duller', await tab.evaluate(() => dull.frequency.value) === 500);
const many = await take(() => { for (let i = 0; i < 40; i++) s.hear('gun', { tune: 1 + i / 1000 }); });
check('of several recordings each has its turn', many.length === 40 && new Set(many.map((m) => m.secs)).size === 2);
check('not the same one twice at once', (await take(() => { s.play('gun', 1, 0, false, 2); s.play('gun', 1, 0, false, 2); })).length === 1);
check('notes still play', (await take(() => s.play('step'))).length === 1);
check('muted is silent', (await take(() => { s.mute(true); s.play('one'); })).length === 0);
check('no errors', !wrong.length, wrong.join(' '));
// The sound card rests when nothing was heard for a while: here for 0.4 seconds.
{
  const soon = { name: 'soon', setup(b) { b.onLoad({ filter: /quiet\.ts$/ }, ({ path }) => { const s = readFileSync(path, 'utf8'), contents = s.replace('QUIET = 20', 'QUIET = 0.4'); if (s === contents) throw new Error('no QUIET'); return { contents, loader: 'ts' }; }); } };
  const page = `
import { Synth, Clips, Stereo } from './src';
globalThis.all = {
  synth: new Synth({ a: ['sine', 500, 500, 0.1, 0.5], b: ['sine', 700, 700, 0.1, 0.5], long: ['sine', 500, 500, 0.3, 0.5, 0.9] }),
  clips: new Clips({ a: ${JSON.stringify(wav(0.1))}, b: ${JSON.stringify(wav(0.1))}, long: ${JSON.stringify(wav(1.2))} }),
  stereo: new Stereo({ a: ${JSON.stringify(wav(0.1))}, b: [['hiss', 900, 90, 0.1, 0.5]], long: [['sine', 500, 500, 0.3, 0.5, 0.9]] }),
};
globalThis.begun = 0;
for (const S of [OscillatorNode, AudioBufferSourceNode]) { const start = S.prototype.start; S.prototype.start = function (...a) { begun++; return start.apply(this, a); }; }
addEventListener('click', () => { for (const s of Object.values(all)) s.wake(); });
`;
  const tab = await browser.newPage(), wrong = [];
  tab.on('pageerror', (e) => wrong.push(e.message));
  await tab.setContent('<p>x</p>');
  await tab.addScriptTag({ content: (await build({ stdin: { contents: page, resolveDir: '.', loader: 'ts' }, plugins: [soon], bundle: true, format: 'iife', write: false })).outputFiles[0].text });
  await tab.click('p'); await tab.waitForTimeout(150);
  for (const kind of ['synth', 'clips', 'stereo']) {
    const state = () => tab.evaluate((k) => all[k].c.state, kind), play = (...names) => tab.evaluate(([k, names]) => { begun = 0; for (const n of names) all[k].play(n); return begun; }, [kind, names]), until = (s) => tab.waitForFunction(([k, s]) => all[k].c.state === s, [kind, s], { timeout: 5000 }).then(() => true, () => false);
    check(`${kind}: the sound card rests after a silence`, await until('suspended'));
    check(`${kind}: two sounds at once wake it and neither is lost`, await play('a', 'b') === 2 && await until('running'));
    check(`${kind}: and it rests again`, await until('suspended'));
    await play('long'); await tab.waitForTimeout(1050);
    check(`${kind}: but not before a long sound has ended`, await state() === 'running' && await until('suspended'));
    await tab.click('p');
    check(`${kind}: a press wakes it too`, await until('running'));
    // In Safari the card still says at that moment that it runs, though it has been told to stop. Here it is made to. A busy
    // machine takes a while to wake it, and then it soon rests again, so what counts is that it ran at all after it had stopped.
    const torn = await tab.evaluate((k) => new Promise((f) => { const c = all[k].c, stop = c.suspend; c.suspend = () => { c.suspend = stop; const done = c.suspend(); Object.defineProperty(c, 'state', { configurable: true, get: () => 'running' }); all[k].play('a'); delete c.state; void done.then(() => { const on = () => { if (c.state === 'running') f('running'); }; c.addEventListener('statechange', on); on(); setTimeout(() => f(c.state), 5000); }); return done; }; }), kind);
    check(`${kind}: a sound just as it goes to rest wakes it again`, torn === 'running', torn);
  }
  await tab.waitForFunction(() => all.synth.c.state === 'suspended');
  // A browser that wants another press first.
  const late = await tab.evaluate(async () => { const c = all.synth.c, r = c.resume; c.resume = () => new Promise(() => {}); all.synth.play('a'); await new Promise((f) => setTimeout(f, 1100)); begun = 0; all.synth.play('b'); all.synth.play('a'); const n = begun; c.resume = r; return n; });
  check('where it does not come back by itself, sounds do not pile up', late === 0, String(late));
  await tab.click('p');
  check('and the next press brings it back', await tab.waitForFunction(() => all.synth.c.state === 'running', null, { timeout: 3000 }).then(() => true, () => false));
  // Another tab or app in front: no waiting, here for the 20 seconds that it takes otherwise.
  await tab.evaluate(() => {
    window.hide = (on) => { Object.defineProperty(document, 'hidden', { configurable: true, value: on }); document.dispatchEvent(new Event('visibilitychange')); };
    for (const s of Object.values(all)) { s.wake(); s.quiet.secs = 20; }
  });
  for (const kind of ['synth', 'clips', 'stereo']) {
    const run = (f, a) => tab.evaluate(f, [kind, a]), until = (s) => tab.waitForFunction(([k, s]) => all[k].c.state === s, [kind, s], { timeout: 4000 }).then(() => true, () => false);
    await run(([k]) => all[k].wake()); await until('running');
    await run(([k]) => { all[k].play('a'); hide(true); });
    check(`${kind}: out of sight the sound card rests at once`, await until('suspended'));
    await run(([k]) => { begun = 0; all[k].play('long'); });
    const rang = await until('running'); await tab.waitForTimeout(700);
    check(`${kind}: a sound that begins there is heard to its end`, rang && await run(([k]) => begun && all[k].c.state) === 'running' && await until('suspended'));
    await run(() => hide(false)); await tab.waitForTimeout(150);
    check(`${kind}: back, it waits for the next sound, and then stays on as before`, await run(([k]) => all[k].c.state) === 'suspended' && await run(([k]) => { all[k].play('b'); }) === undefined && await until('running') && await tab.waitForTimeout(700).then(() => run(([k]) => all[k].c.state)) === 'running');
  }
  await tab.evaluate(() => all.synth.close()); await tab.waitForTimeout(700);
  check('closed, it stays closed, without errors', await tab.evaluate(() => all.synth.c === null) && !wrong.length, wrong.join(' '));
}
// Music: what really comes out of it while tracks begin, fade into each other, rest and go on.
{
  /** Tones one after the other, [Hz, seconds], as a WAV. */
  const tones = (...parts) => { const at = []; for (const [hz, secs] of parts) for (let i = 0; i < secs * 8000; i++) at.push(Math.sin((i / 8000) * hz * 2 * Math.PI) * 0.8); const b = Buffer.from(wav(at.length / 8000).split(',')[1], 'base64'); at.forEach((v, i) => b.writeInt16LE(v * 32767, 44 + i * 2)); return `data:audio/wav;base64,${b.toString('base64')}`; };
  const page = `
import { Music } from './src';
let away = false;
Object.defineProperty(document, 'hidden', { get: () => away });
globalThis.away = (on) => { away = on; document.dispatchEvent(new Event('visibilitychange')); };
globalThis.beats = []; globalThis.ended = 0;
globalThis.lone = new OfflineAudioContext(1, 48000, 48000).createBuffer(1, 48000, 48000);
lone.getChannelData(0).forEach((_, i, d) => { d[i] = Math.sin(i / 48000 * 3000 * 2 * Math.PI) * 0.8; });
globalThis.m = new Music({
  low: ${JSON.stringify(tones([500, 0.25]))}, high: ${JSON.stringify(tones([1500, 0.25]))}, slow: 'http://slow.test/slow.wav', gone: 'http://slow.test/gone.wav',
  opening: { file: ${JSON.stringify(tones([500, 0.4], [1500, 0.4], [2500, 0.4]))}, from: 0.4, to: 0.8 }, loaded: [lone], none: [],
  tune: { secs: 0.1, beat: (n, at) => { beats.push([n, at]); return [['sine', 1000, 1000, 0.09, 0.8], ['hiss', 900, 90, 0.05, 0.1]]; } },
  wind: (out) => { const o = out.context.createOscillator(); o.frequency.value = 2000; o.connect(out); o.start(); return () => { ended++; o.stop(); }; },
}, 1);
addEventListener('click', () => { m.wake(); if (!globalThis.ear || ear.context !== m.c) { globalThis.ear = m.c.createAnalyser(); ear.fftSize = 1024; ear.smoothingTimeConstant = 0; m.out.connect(ear); } });
/** How loud each of the tones is now, 1 for full. */
globalThis.heard = () => { const d = new Float32Array(512); ear.getFloatFrequencyData(d); const at = (hz) => { const i = Math.round(hz / ear.context.sampleRate * 1024); return +(10 ** (Math.max(d[i - 1], d[i], d[i + 1]) / 20) * 2.5).toFixed(2); }; return { 500: at(500), 1000: at(1000), 1500: at(1500), 2000: at(2000), 2500: at(2500), 3000: at(3000) }; };
/** The same again and again for so long. */
globalThis.listen = async (ms) => { const all = []; for (const end = performance.now() + ms; performance.now() < end; await new Promise((f) => setTimeout(f, 15))) all.push(heard()); return all; };
`;
  const tab = await browser.newPage(), wrong = [];
  tab.on('pageerror', (e) => wrong.push(e.message));
  let asked = 0;
  await tab.route('http://slow.test/**', async (r) => { if (r.request().url().includes('gone')) { asked++; return r.fulfill({ status: 404, body: 'no' }); } await new Promise((f) => setTimeout(f, 700)); await r.fulfill({ body: Buffer.from(tones([2500, 0.25]).split(',')[1], 'base64'), headers: { 'access-control-allow-origin': '*' } }); });
  await tab.setContent('<p>x</p>');
  await tab.addScriptTag({ content: (await build({ stdin: { contents: page, resolveDir: '.', loader: 'ts' }, bundle: true, format: 'iife', write: false })).outputFiles[0].text });
  const run = (f) => tab.evaluate(`(${f})()`), wait = (ms) => tab.waitForTimeout(ms), only = (h, hz) => Object.entries(h).every(([k, v]) => (+k === hz ? v > 0.25 : v < 0.1)), show = JSON.stringify;

  await run(() => m.play('low', 0));
  await tab.click('p'); await wait(300);
  let all = await run(() => listen(800));
  check('music asked for before the press begins with it, and goes round without a gap', all.length > 20 && all.every((h) => only(h, 500)), show(all.find((h) => !only(h, 500)) ?? all[0]));
  await run(() => m.play('high', 0.6)); await wait(50);
  all = await run(() => listen(900));
  const both = all.filter((h) => h[500] > 0.1 && h[1500] > 0.1).length, falls = all.every((h, i) => !i || h[500] <= all[i - 1][500] + 0.08);
  check('one fades into the other', both > 5 && falls && only(all.at(-1), 1500), `${both} ${falls} ${show(all.at(-1))}`);
  await run(() => { m.play('low', 0.5); }); await wait(200);
  await run(() => m.play('high', 0.3)); await wait(500);
  check('turned back halfway, one voice is left', await run(() => m.voices.length) === 1 && only(await run(() => heard()), 1500));

  await run(() => m.play('slow', 0.1)); await wait(300);
  const still = await run(() => heard()); await wait(900);
  check('while a recording is read the last one goes on', only(still, 1500) && only(await run(() => heard()), 2500), show(still));
  await run(() => m.play('gone', 0.05)); await wait(400);
  for (let i = 0; i < 20; i++) await run(() => m.play('gone'));
  check('one that is not there is silence, and is not asked for again and again', only(await run(() => heard()), 0) && asked === 1, `${asked}`);
  await run(() => m.play('opening', 0)); await wait(200);
  const first = await run(() => heard()); await wait(400);
  all = await run(() => listen(1200));
  check('an opening is heard once, then the part from there on', only(first, 500) && all.every((h) => h[500] < 0.1 && h[2500] < 0.1), show([first, all.at(-1)]));
  await run(() => m.play('loaded', 0)); await wait(200);
  check('a list of recordings that are loaded', only(await run(() => heard()), 3000));

  await run(() => m.play('tune', 0)); await wait(1000);
  const tune = await run(() => beats);
  check('a tune is asked for every beat once, evenly', tune.length > 8 && tune.every(([n, at], i) => n === i && (!i || Math.abs(at - tune[i - 1][1] - 0.1) < 1e-6)), show(tune));
  all = await run(() => listen(700));
  check('and is heard', all.some((h) => h[1000] > 0.1), show(all));
  for (const [name, off, on] of [['a pause', () => m.hold(true), () => m.hold(false)], ['another tab', () => away(true), () => away(false)]]) {
    await run(off); await wait(200);
    const a = await run(() => [beats.length, m.c.currentTime, m.c.state]); await wait(500);
    const b = await run(() => [beats.length, m.c.currentTime, m.c.state]);
    await run(() => m.volume = 0.99); await tab.click('p'); await wait(150);
    const c = await run(() => m.c.state);
    await run(on); await wait(500);
    const now = await run(() => beats);
    check(`${name} holds it, also when something is pressed, and it goes on from there`, show(a) === show(b) && a[2] === 'suspended' && c === 'suspended' && now.length > a[0] && now.every(([n], i) => n === i) && Math.abs(now[a[0]][1] - now[a[0] - 1][1] - 0.1) < 1e-6, show([a, b, c, now.length]));
  }
  await run(() => { m.play('wind', 0); m.volume = 0.5; }); await wait(400);
  const half = (await run(() => heard()))[2000];
  await run(() => { m.muted = true; }); await wait(500);
  const none = (await run(() => heard()))[2000];
  await run(() => { m.muted = false; m.volume = 1; }); await wait(500);
  const full = (await run(() => heard()))[2000];
  check('the volume, and muted', none < 0.01 && Math.abs(half / full - 0.5) < 0.1, `${half} ${none} ${full}`);
  await run(() => m.stop(0.2)); await wait(600);
  check('after the end it is stopped and the sound card rests', await run(() => ended === 1 && m.now === null && m.c.state === 'suspended' && !m.timer));
  await run(() => m.play('low', 0)); await wait(300);
  check('and it can begin again', only(await run(() => heard()), 500));
  await run(() => m.close()); await tab.click('p'); await wait(300);
  check('closed, the next press begins it anew', only(await run(() => heard()), 500));
  check('no errors', !wrong.length, wrong.join(' '));
}
await browser.close();
process.exit(failures ? 1 : 0);
