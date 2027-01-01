// The workshop against made-up AIs that speak both languages, and the sample page from the address
// to a level that is played. Never asks a real AI. Needs `bun examples/level/build.mjs`.
import { build } from 'esbuild';
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra === '' ? '' : `  ${extra}`}`); };

// ---- the made-up AIs ----------------------------------------------------------------
const KEY = 'sk-test-1234567890abcdef';
const seen = [];
let answers = [];
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization', 'access-control-allow-methods': '*' };
const ai = createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  const send = (status, data, type = 'application/json') => { res.writeHead(status, { ...cors, 'content-type': type }); res.end(typeof data === 'string' ? data : JSON.stringify(data)); };
  if (req.method === 'OPTIONS') return send(204, '');
  seen.push({ url: req.url, headers: req.headers, body: body && JSON.parse(body) });
  const own = req.url.startsWith('/anthropic/');
  const key = own ? req.headers['x-api-key'] : req.headers.authorization?.replace('Bearer ', '');
  if (req.url.startsWith('/moved/')) { res.writeHead(302, { ...cors, location: '/v1/models' }); return res.end(); }
  if (req.url.startsWith('/none/')) return send(200, '<html>hello</html>', 'text/html');
  if (!req.url.startsWith('/free/') && key !== KEY) return send(401, { error: { message: `Incorrect API key provided: ${key}` } });
  if (/\/models(\?|$)/.test(req.url)) {
    if (own) return send(200, { data: [{ id: 'claude-x', display_name: 'Claude X', max_tokens: 8000 }], has_more: false });
    if (req.url.startsWith('/late/v1')) return send(404, { error: { message: 'no such page' } });
    return send(200, { object: 'list', data: [{ id: 'big' }, { id: 'text-embedding-9' }, { id: 'big' }, { id: 'small' }, { nothing: 1 }] });
  }
  const a = answers.shift();
  if (a === undefined) return send(500, { error: { message: 'nothing left' } });
  if (a.status) return send(a.status, a.body);
  if (a.whole) return send(200, { choices: [{ message: { content: a.whole }, finish_reason: 'stop' }] });
  res.writeHead(200, { ...cors, 'content-type': 'text/event-stream' });
  if (a.hang) return void res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: '{"ti' } }] })}\n\n`);
  const text = Buffer.from((a.text ?? '').match(/[\s\S]{1,7}/gu)?.map((p) => `event: x\r\ndata: ${JSON.stringify(own ? { type: 'content_block_delta', delta: { type: 'text_delta', text: p } } : { choices: [{ delta: { content: p } }] })}\r\n\r\n`).join('') ?? '');
  // Cut anywhere, also in the middle of a letter.
  for (let i = 0; i < text.length; i += 101) res.write(text.subarray(i, i + 101));
  if (a.broke) res.write(`data: ${JSON.stringify({ error: { type: 'overloaded_error', message: 'Overloaded' } })}\n\n`);
  else res.write(`data: ${JSON.stringify(own ? { type: 'message_delta', delta: { stop_reason: a.end ?? 'end_turn' } } : { choices: [{ delta: {}, finish_reason: a.end ?? 'stop' }] })}\n\ndata: [DONE]\n\n`);
  res.end();
});
await new Promise((r) => ai.listen(0, '127.0.0.1', r));
const at = `http://127.0.0.1:${ai.address().port}`;

// ---- on its own ---------------------------------------------------------------------
const load = async (file) => import('data:text/javascript;base64,' + Buffer.from((await build({ entryPoints: [file], bundle: true, format: 'esm', write: false })).outputFiles[0].contents).toString('base64'));
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
const W = await load('src/workshop/index.ts');
const { LEVEL, SAMPLE } = await load('examples/level/level.ts');
const fails = async (p) => { try { await p; return 'nothing'; } catch (e) { return e; } };

let f = await W.findModels({ url: `127.0.0.1:${ai.address().port}`, key: ` ${KEY}\n` });
check('an address without its last part is completed', f.url === `${at}/v1`, f.url);
check('models are listed once, odd ones marked', JSON.stringify(f.models.map((m) => [m.id, m.writes])) === '[["big",true],["text-embedding-9",false],["small",true]]', JSON.stringify(f.models));
check('an address copied from the manual works', (await W.findModels({ url: `${at}/v1/chat/completions/`, key: KEY })).url === `${at}/v1`);
check('a place without the usual last part is found', (await W.findModels({ url: `${at}/late`, key: KEY })).url === `${at}/late`);
const own = await W.findModels({ url: `${at}/anthropic`, key: KEY });
check('the other language is spoken where it is needed', own.models[0].name === 'Claude X' && own.models[0].most === 8000 && seen.at(-1).headers['x-api-key'] === KEY && !seen.at(-1).headers.authorization);
check('no key is needed on the own computer', (await W.findModels({ url: `${at}/free`, key: '' })).models.length === 3 && !seen.at(-1).headers.authorization);
let e = await fails(W.findModels({ url: `${at}/v1`, key: 'sk-wrong-key-000000' }));
check('a wrong key is said, and never repeated', e.trouble === 'key' && !/wrong/.test(e.message), e.message);
check('a key with odd letters', (await fails(W.findModels({ url: `${at}/v1`, key: '密钥' }))).trouble === 'key');
check('no list', (await fails(W.findModels({ url: `${at}/none`, key: KEY }))).trouble === 'missing');
check('a key does not follow to another address', (await fails(W.findModels({ url: `${at}/moved/v1`, key: KEY }))).trouble === 'unreachable');
check('nobody there', (await fails(W.findModels({ url: 'http://127.0.0.1:9', key: KEY }))).trouble === 'unreachable');
for (const url of ['http://example.com/v1', 'ftp://example.com', '', 'https://me:pw@example.com', 'http://10.example.com']) check(`refused before anything is sent: ${url || 'nothing'}`, (await fails(W.findModels({ url, key: KEY }))).trouble === 'address');

const open = W.connect({ url: `${at}/v1`, key: KEY }, { id: 'big' });
const claude = W.connect({ url: own.url, key: KEY }, own.models[0]);
const hello = [{ role: 'user', content: 'hello' }];
for (const [name, ask] of [['one', open], ['the other', claude]]) {
  answers = [{ text: '星星和面包 🍞 '.repeat(9) }, { text: 'too long', end: ask === open ? 'length' : 'max_tokens' }, { text: 'no', end: ask === open ? 'content_filter' : 'refusal' }, { text: 'half', broke: true }, { status: 429, body: { error: { message: 'slow down' } } }];
  let last = '';
  const a = await ask(hello, { onText: (t) => { last = t; } });
  check(`${name} language: an answer in pieces`, a.text === '星星和面包 🍞 '.repeat(9) && last === a.text && !a.cut);
  check(`${name} language: cut short`, (await ask(hello)).cut);
  check(`${name} language: a no`, (await fails(ask(hello))).trouble === 'declined');
  check(`${name} language: trouble half way`, (await fails(ask(hello))).trouble === 'busy');
  check(`${name} language: too many`, (await fails(ask(hello))).trouble === 'limit');
}
check('only the one that asks for it is told a length', seen.at(-1).body.max_tokens === 8000 && !('max_tokens' in seen.at(-6).body));
answers = [{ whole: 'all at once' }];
check('an answer in one piece', (await open(hello)).text === 'all at once');
answers = [{ hang: true }];
const stop = new AbortController();
setTimeout(() => stop.abort(), 100);
check('it can be stopped', (await fails(open(hello, { signal: stop.signal }))).name === 'AbortError');

W.keepLink('c', { url: at, key: KEY, model: 'big' }, false);
check('the key is not kept unless asked for', !store.get('c').includes(KEY) && W.keptLink('c').model === 'big' && W.keptLink('c').key === '');
W.keepLink('c', { url: at, key: KEY, model: 'big' }, true);
check('and kept if so', W.keptLink('c').key === KEY);
W.keepLink('c', { url: at, key: KEY, model: 'big' }, false);
check('and forgotten again', !store.get('c').includes(KEY));

// ---- fields and levels ----------------------------------------------------------------
check('the sample is a sound level', !W.look(LEVEL, SAMPLE).wrong.length, W.look(LEVEL, SAMPLE).wrong.join(' | '));
const wrong = (change) => W.look(LEVEL, { ...SAMPLE, ...change }).wrong.join(' | ');
check('faults are named', /title: 20 letters/.test(wrong({ title: 'x'.repeat(20) })) && /sky: "red"/.test(wrong({ sky: 'red' })) && /map\[0\]: unknown letters "Z"/.test(wrong({ map: ['Z...................', ...SAMPLE.map.slice(1)] })) && /story: a text is missing/.test(wrong({ story: undefined })));
check('a gap nobody can jump', /cannot be reached/.test(wrong({ map: SAMPLE.map.map((r, i) => (i >= 6 && i <= 9 ? '.'.repeat(20) : r)) })));
check('nonsense does no harm', [null, 7, 'x', [], { map: { length: 9 } }].every((v) => W.look(LEVEL, v).wrong.length));
const more = W.look(LEVEL, JSON.parse(`{"__proto__":{"x":1},"extra":"<script>",${JSON.stringify(SAMPLE).slice(1)}`));
check('what was not asked for is left out', !more.wrong.length && Object.keys(more.made).join() === Object.keys(SAMPLE).join() && more.made.x === undefined);
check('rows that are a letter short are mended', !wrong({ map: SAMPLE.map.map((r) => r.slice(0, 19)) }));
const num = [];
check('numbers stay in their range', W.num('n', 1, 5, true).read('3', 'n', num) === 3 && !num.length && (W.num('n', 1, 5, true).read(2.5, 'n', num), W.num('n', 1, 5).read(NaN, 'n', num), W.num('n', 1, 5).read(9, 'n', num), num.length === 3));

const good = '好了：\n```json\n' + JSON.stringify(SAMPLE, null, 1) + '\n```';
const o = { wish: '面包房', language: '简体中文' };
answers = [{ text: '```json\n{"title": "x"}\n```' }, { text: '{ broken' }, { text: good }];
const from = seen.length;
const r = await W.make(open, LEVEL, o);
check('it is told what is wrong until it is right', r.tries === 3 && r.made.title === SAMPLE.title && seen[from + 1].body.messages.length === 3 && seen[from + 1].body.messages[2].content.includes('story: a text is missing') && seen[from + 2].body.messages[4].content.includes('no valid JSON'));
check('it is told the fields, the wish and the language', ['"sky": colour', 'texts of exactly 20 letters', '面包房', '简体中文'].every((t) => seen[from].body.messages[0].content.includes(t)), `${seen[from].body.messages[0].content.length} letters`);
answers = [{ text: '{}' }, { text: '{}' }, { text: '{}' }];
e = await fails(W.make(open, LEVEL, o));
check('it gives up after three tries', e instanceof W.MakeError && e.wrong.length > 3 && !answers.length);
answers = [{ text: '这个不适合放进游戏。' }];
e = await fails(W.make(open, LEVEL, o));
check('a no in words', e.trouble === 'declined' && e.message.includes('不适合'));

const shelf = new W.Shelf('s', LEVEL);
shelf.add('a', SAMPLE);
shelf.add('b', { ...SAMPLE, title: '二' });
store.set('s', store.get('s').replace('"works":[', '"works":[{"wish":"old","made":{"title":"old"}},null,'));
check('works are still there, broken ones are not', new W.Shelf('s', LEVEL).works.map((w) => w.wish).join() === 'b,a');
shelf.drop(shelf.works[0].id);
check('one can be dropped', new W.Shelf('s', LEVEL).works.map((w) => w.wish).join() === 'a');

// ---- the sample page --------------------------------------------------------------------
mkdirSync('test/out', { recursive: true });
const site = createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(readFileSync('examples/level/out/index.html')); });
await new Promise((r2) => site.listen(0, '127.0.0.1', r2));
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
page.on('pageerror', (err) => check('no page errors', false, String(err)));
const home = `http://127.0.0.1:${site.address().port}/`;
const says = (id, what) => page.waitForFunction(([i, w]) => document.getElementById(i).textContent.includes(w), [id, what], { timeout: 8000 }).then(() => true, () => false);
await page.goto(home);
check('nothing can be asked before a model is chosen', await page.isDisabled('#go'));
await page.fill('#url', `${at}/v1`);
await page.fill('#key', 'sk-wrong-key-000000');
await page.click('#find');
check('page: a wrong key', await says('linked', '密钥不对'));
await page.fill('#key', KEY);
await page.click('#find');
check('page: the list is there', await says('linked', '3 个模型') && await page.locator('#model optgroup').count() === 2 && await page.isDisabled('#go'));
await page.selectOption('#model', 'small');
await page.fill('#wish', '半夜的面包房');
const tower = { ...SAMPLE, title: '灯塔<b>' , sky: '#bfe6ff', ledge: '#d6336c' };
answers = [{ text: '```json\n{}\n```' }, { text: '```json\n' + JSON.stringify(tower) + '\n```' }];
await page.click('#go');
check('page: a level is made', await says('made', '做好了') && seen.at(-1).body.model === 'small');
check('page: its texts are only text', (await page.textContent('#title')) === '灯塔<b>' && await page.locator('#title b').count() === 0);
await page.screenshot({ path: 'test/out/level.png', fullPage: true });
await page.click('#play');
await page.waitForFunction(() => window.__hop?.state().ready);
await page.waitForTimeout(400);
const s = await page.evaluate(() => { const h = window.__hop; return { ...h.state(), most: h.map.blocks.filter((b) => b.alive).length }; });
check('page: it is played, with stars', s.stars >= 10, JSON.stringify(s));
await page.screenshot({ path: 'test/out/level-play.png', caret: 'initial' });
// Climb it by the rules of the game: from ledge to ledge, each no further than two jumps carry.
const climbed = await page.evaluate(async () => {
  const h = window.__hop, bs = h.map.blocks.filter((b) => b.alive && b.y < h.map.pageH - 10);
  const found = new Set(bs.filter((b) => b.y > h.map.pageH - 165)), open = [...found];
  while (open.length) { const a = open.pop(); for (const b of bs) if (!found.has(b) && b.y <= a.y + 600 && b.y >= a.y - 165 && b.x <= a.x + a.w + 130 && b.x + b.w >= a.x - 130) { found.add(b); open.push(b); } }
  return [found.size, bs.length];
});
check('page: every ledge can be reached', climbed[0] === climbed[1] && climbed[1] >= 10, climbed.join('/'));
await page.keyboard.press('Escape');
check('page: Esc goes back', await page.waitForFunction(() => !document.getElementById('maker').hidden && document.getElementById('field').hidden).then(() => true, () => false));
check('page: the key is not kept', !(await page.evaluate(() => JSON.stringify({ ...localStorage }))).includes(KEY));
await page.reload();
check('page: the work and the address are still there, the key is not', (await page.textContent('#title')) === '灯塔<b>' && (await page.inputValue('#url')) === `${at}/v1` && (await page.inputValue('#key')) === '');
await page.fill('#key', KEY);
await page.check('#save');
await page.click('#find');
await says('linked', '3 个模型');
check('page: the model of the last time is chosen again', (await page.inputValue('#model')) === 'small');
await page.reload();
check('page: a kept key comes back', (await page.inputValue('#key')) === KEY);
await page.fill('#url', 'https://example.com/v1');
check('page: but not for another address', (await page.inputValue('#key')) === '');
await page.fill('#url', `${at}/none`);
await page.fill('#key', KEY);
await page.click('#find');
await says('linked', '没有给出模型列表');
await page.fill('#url', `${at}/v1`);
await page.fill('#key', KEY);
await page.click('#find');
await says('linked', '3 个模型');
await page.fill('#wish', '改');
answers = [{ hang: true }];
await page.click('#go');
await says('made', '已经');
await page.click('#stop');
check('page: it can be stopped', await page.waitForFunction(() => document.getElementById('stop').hidden && !document.getElementById('go').disabled).then(() => true, () => false));

const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const small = await phone.newPage();
await small.goto(home);
check('phone: nothing is too wide', await small.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
await small.screenshot({ path: 'test/out/level-phone.png', fullPage: true });
// The one for WebKit taps where the button is, without going there first.
await small.locator('#play').scrollIntoViewIfNeeded();
await small.tap('#play');
await small.waitForFunction(() => window.__hop?.state().ready);
check('phone: it is played, with stars', (await small.evaluate(() => window.__hop.state())).stars >= 10);
await small.screenshot({ path: 'test/out/level-phone-play.png' });
await browser.close();
site.close();
ai.closeAllConnections();
ai.close();
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
