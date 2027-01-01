// `Assets` on a network that is slow, loses files, never answers or has nothing: what is asked for again, what
// the progress says, and that `Clips`, `Stereo` and `Figures` take what it gives.
import { build } from 'esbuild';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };
/** Silence of so many seconds as a WAV. */
const wav = (secs) => { const n = secs * 8000, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); return b; };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

const js = (await build({ stdin: { contents: `import { Assets, AssetsError, Clips, Figures, Stereo } from './src'; Object.assign(window, { Assets, AssetsError, Clips, Figures, Stereo });`, resolveDir: '.', loader: 'ts' }, bundle: true, format: 'iife', write: false })).outputFiles[0].text;
const browser = await chromium.launch(), p = await browser.newPage(), errors = [];
p.on('pageerror', (e) => errors.push(e.message));

// Named for how they fare: `twice` fails two times, `never` always, `hang` once gets no answer, `text` is no such file.
const asked = [];
let online = true, now = 0, most = 0;
// Not the addresses of what is in hand already.
await p.route(/^https?:/, async (r) => {
  const name = new URL(r.request().url()).pathname.slice(1);
  if (!name) return r.fulfill({ contentType: 'text/html', body: `<!doctype html><p>x</p><script>${js}</script>` });
  asked.push(name);
  const n = asked.filter((a) => a === name).length;
  most = Math.max(most, ++now);
  await new Promise((f) => setTimeout(f, 10));
  now--;
  if (!online || name.startsWith('never') || (name.startsWith('twice') && n < 3)) return r.abort();
  if (name.startsWith('hang') && n < 2) return;
  if (name.startsWith('gone')) return r.fulfill({ status: 404, body: '' });
  if (name.startsWith('text')) return r.fulfill({ body: 'hello' });
  return r.fulfill(name.endsWith('.png') ? { contentType: 'image/png', body: png } : { contentType: 'audio/wav', body: wav(name.includes('long') ? 0.6 : 0.3) });
});
await p.goto('https://game.test/');
const times = (name) => asked.filter((a) => a === name).length;
await p.evaluate(() => { window.tried = (a) => a.load().then(() => 'all', (e) => (e instanceof AssetsError ? { pictures: e.pictures, sounds: e.sounds, says: e.message } : String(e))); });

{
  const t = await p.evaluate(async () => {
    const seen = [], a = (window.a = new Assets({ pictures: { cat: ['cat-1.png', 'cat-2.png'], sky: 'sky.png', same: 'sky.png' }, sounds: { hit: 'hit.wav', rail: ['rail.wav', 'rail-long.wav'] } }, (k) => seen.push(k)));
    let early = '';
    try { a.picture('sky'); } catch (e) { early = e.message; }
    const before = [a.progress, a.sound('hit').length], both = a.load() === a.load(), how = await tried(a);
    return { before, early, both, how, seen, sky: a.picture('sky').naturalWidth, cat: a.picture('cat').length, same: a.picture('sky') === a.picture('same'), rail: a.sound('rail').map((b) => +b.duration.toFixed(1)).join(), end: a.progress };
  });
  check('before it is loaded there is nothing, and it says so', t.before.join() === '0,0' && t.early.includes('sky.png'), JSON.stringify(t));
  check('pictures and sounds are loaded together', t.how === 'all' && t.sky === 1 && t.cat === 2 && t.rail === '0.3,0.6', JSON.stringify(t));
  check('the progress goes up file by file to 1', t.seen.length === 6 && t.seen.every((k, i) => Math.abs(k - (i + 1) / 6) < 1e-9) && t.end === 1, t.seen.join());
  check('nothing is asked for twice', t.both && t.same && asked.length === 6, asked.join());
  await p.evaluate(() => a.load());
  check('loaded once, there is nothing left to load', asked.length === 6);
}
{
  const t = await p.evaluate(async () => { const a = new Assets({ pictures: { a: 'twice.png' }, sounds: { b: 'twice.wav' } }); return [await tried(a), a.progress].join(); });
  check('what fails twice is asked for a third time', t === 'all,1' && times('twice.png') === 3 && times('twice.wav') === 3, `${t} ${asked}`);
}
{
  const t = await p.evaluate(async () => {
    const a = new Assets({ pictures: { ok: 'fine.png', no: 'never.png', text: 'text.png' }, sounds: { ok: 'fine.wav', no: 'gone.wav', text: ['text.wav', 'fine.wav'] } });
    return { how: await tried(a), progress: a.progress, ok: a.picture('ok').naturalWidth, no: a.sound('no').length, some: a.sound('text').length };
  });
  check('what stays away is named', t.how.pictures?.join() === 'never.png,text.png' && t.how.sounds.join() === 'gone.wav,text.wav' && t.how.says.includes('never.png'), JSON.stringify(t));
  check('the rest is there, and a missing sound is only silent', t.ok === 1 && t.no === 0 && t.some === 1 && Math.abs(t.progress - 2 / 6) < 1e-9, JSON.stringify(t));
}
{
  await p.evaluate(() => { window.b = new Assets({ pictures: { one: 'one.png', two: 'two.png' }, sounds: { three: 'three.wav' } }); });
  online = false;
  const off = await p.evaluate(() => tried(b));
  online = true;
  const on = await p.evaluate(async () => [await tried(b), b.progress, b.picture('two').naturalWidth].join());
  check('without a network it fails, and with one again it can be loaded', off.pictures?.length === 2 && off.sounds.length === 1 && on === 'all,1,1', `${JSON.stringify(off)} ${on}`);
  const was = asked.length;
  const t = await p.evaluate(() => tried(new Assets({ pictures: { a: 'hang.png' }, sounds: { b: 'hang.wav' } }, undefined, 0.3)));
  check('what gets no answer is given up and asked for again', t === 'all' && asked.length === was + 4, `${JSON.stringify(t)} ${asked.slice(was)}`);
}
{
  most = 0;
  const n = await p.evaluate(async () => { const a = new Assets({ pictures: { all: Array.from({ length: 40 }, (_, i) => `many-${i}.png`) } }); await a.load(); return a.picture('all').length; });
  check('many files wait for their turn', n === 40 && most <= 6 && most > 2, `${n} ${most}`);
  check('nothing to load is done at once', await p.evaluate(async () => { const a = new Assets({}); return a.progress === 1 && (await tried(a)) === 'all'; }));
  const data = await p.evaluate(([w, i]) => tried(new Assets({ pictures: { a: i }, sounds: { b: w } })), [`data:audio/wav;base64,${wav(0.1).toString('base64')}`, `data:image/png;base64,${png.toString('base64')}`]);
  const bad = await p.evaluate(() => tried(new Assets({ pictures: { a: `data:image/png;base64,${'A'.repeat(5000)}` } })));
  check('files inside the page work too, and a broken one is not told in full', data === 'all' && bad.says.length < 100, JSON.stringify([data, bad.says]));
}
{
  await p.evaluate(() => {
    window.log = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (t = 0) { log.push(+this.buffer.duration.toFixed(1)); return start.call(this, t); };
    window.clips = new Clips({ rail: a.sound('rail'), hit: a.sound('hit')[0] }, 0);
    window.stereo = new Stereo({ rail: a.sound('rail'), hit: a.sound('hit')[0], none: [], step: [['hiss', 900, 90, 0.1, 0.5]] }, 0);
    addEventListener('click', () => { clips.wake(); stereo.wake(); });
  });
  const was = asked.length;
  await p.click('p');
  await p.waitForTimeout(200);
  const t = await p.evaluate(() => { const take = (f) => { log.length = 0; f(); return [...new Set(log)].sort().join(); }; return { clips: take(() => { for (let i = 0; i < 30; i++) clips.play('rail'); }), one: take(() => clips.play('hit')), stereo: take(() => { for (let i = 0; i < 30; i++) stereo.play('rail'); }), hit: take(() => stereo.play('hit')), none: take(() => stereo.play('none')), step: take(() => stereo.play('step')) }; });
  check('Clips play what was loaded', t.clips === '0.3,0.6' && t.one === '0.3', JSON.stringify(t));
  check('so does Stereo, beside its notes', t.stereo === '0.3,0.6' && t.hit === '0.3' && t.none === '' && t.step === '0.5', JSON.stringify(t));
  const f = await p.evaluate(async () => { const f = new Figures(1, 1, 0, 0); await f.load({ cat: a.picture('cat') }); return f.picture('cat', 1) === a.picture('cat')[1] && f.look('cat', 0, '#000').width > 1; });
  check('and Figures draw it', f && asked.length === was);
}
check('nothing went wrong', !errors.length, errors.join(' | '));
{
  // A site whose rules allow pictures only from itself. Its own way of asking is not enough then.
  await p.goto('https://game.test/');
  await p.evaluate(() => { document.head.insertAdjacentHTML('beforeend', `<meta http-equiv="Content-Security-Policy" content="img-src 'self'">`); window.tried = (a) => a.load().then(() => 'all', String); });
  const was = asked.length, t = await p.evaluate(async () => { const a = new Assets({ pictures: { a: 'strict-1.png' } }), b = new Assets({ pictures: { b: 'strict-2.png' } }); return [await tried(a), await tried(b), a.picture('a').naturalWidth, b.picture('b').naturalWidth].join(); });
  check('a site with strict rules gets its pictures, and is asked twice only for the first', t === 'all,all,1,1' && asked.length === was + 3, `${t} ${asked.slice(was)}`);
}
await browser.close();
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
