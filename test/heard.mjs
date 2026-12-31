// Stereo with recordings: which one is played, how late, how dull, and that notes still work beside them.
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';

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
  }
  await tab.waitForFunction(() => all.synth.c.state === 'suspended');
  // A browser that wants another press first.
  const late = await tab.evaluate(async () => { const c = all.synth.c, r = c.resume; c.resume = () => new Promise(() => {}); all.synth.play('a'); await new Promise((f) => setTimeout(f, 1100)); begun = 0; all.synth.play('b'); all.synth.play('a'); const n = begun; c.resume = r; return n; });
  check('where it does not come back by itself, sounds do not pile up', late === 0, String(late));
  await tab.click('p');
  check('and the next press brings it back', await tab.waitForFunction(() => all.synth.c.state === 'running', null, { timeout: 3000 }).then(() => true, () => false));
  await tab.evaluate(() => all.synth.close()); await tab.waitForTimeout(700);
  check('closed, it stays closed, without errors', await tab.evaluate(() => all.synth.c === null) && !wrong.length, wrong.join(' '));
}
await browser.close();
process.exit(failures ? 1 : 0);
