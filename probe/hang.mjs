import { build } from 'esbuild';
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { cpus } from 'node:os';
const where = process.argv[2], page = `import { Assets } from './src';
const say = (x) => fetch('/say', { method: 'POST', body: JSON.stringify(x) });
let log = [], t0 = 0; const at = () => Math.round(performance.now() - t0);
const f = window.fetch.bind(window);
window.fetch = async (u, o) => { if (!String(u).includes('hang')) return f(u, o); const a = at(); log.push([a, 'fetch']); try { const r = await f(u, o); log.push([at(), 'fetch answered', r.status, r.headers.get('content-type')]); const b = r.blob.bind(r); r.blob = async () => { try { const x = await b(); log.push([at(), 'blob', x.size, x.type]); return x; } catch (e) { log.push([at(), 'blob failed', String(e)]); throw e; } }; return r; } catch (e) { log.push([at(), 'fetch failed', String(e)]); throw e; } };
const I = window.Image;
window.Image = function () { const i = new I(), mark = (e) => log.push([at(), 'img ' + e.type, i.src.slice(0, 30)]); i.addEventListener('load', mark); i.addEventListener('error', mark); return i; };
const some = async (n, name, patience) => { let bad = 0; const times = [];
  for (let k = 0; k < n; k++) { log = []; t0 = performance.now(); try { await new Assets({ pictures: { a: 'hang.png?' + name + k } }, () => {}, patience).load(); times.push(at()); } catch (e) { bad++; await say({ name, k, at: at(), e: String(e), log }); } }
  await say({ name, bad, of: n, longest: Math.max(...times), typical: times.sort((a, b) => a - b)[n >> 1] }); };
(async () => { await some(25, 'calm', 1); await say('load'); await some(40, 'busy', 1); await some(10, 'busy-5s', 5); await say('end'); })();`;
const js = (await build({ stdin: { contents: page, resolveDir: '.', loader: 'ts' }, bundle: true, format: 'iife', write: false })).outputFiles[0].text;
const png = readFileSync('docs/demos/files/stand.png'), seen = new Map(), busy = [];
createServer((q, a) => {
  if (q.url === '/say') { let b = ''; q.on('data', (d) => { b += d; }).on('end', () => { a.end(); console.log('GOT', b, b.includes('"k"') ? JSON.stringify(seen.get(JSON.parse(b).name + JSON.parse(b).k)) : ''); if (b === '"load"') for (let i = 0; i < cpus().length * 3; i++) busy.push(spawn('yes', { stdio: 'ignore' })); if (b === '"end"') { busy.forEach((x) => x.kill()); process.exit(0); } }); return; }
  if (q.url.startsWith('/hang.png')) { const n = q.url.split('?')[1], s = seen.get(n) ?? []; seen.set(n, s); s.push([Date.now() % 1e6, q.headers['sec-fetch-dest']]); q.on('close', () => {}); a.on('close', () => s.push([Date.now() % 1e6, 'closed'])); if (s.filter((x) => x[1] !== 'closed').length === 1) return; a.writeHead(200, { 'content-type': 'image/png' }); a.end(png); return; }
  if (q.url === '/p.js') { a.writeHead(200, { 'content-type': 'text/javascript' }); a.end(js); return; }
  if (q.url === '/') { a.writeHead(200, { 'content-type': 'text/html' }); a.end('<!doctype html><title>probe</title><script src="p.js"></script>'); return; }
  a.writeHead(404); a.end();
}).listen(8099, () => { console.log('==', where, cpus().length); if (where === 'mac') execFileSync('open', ['-a', 'Safari', 'http://localhost:8099/']); if (where === 'iphone') { execFileSync('xcrun', ['simctl', 'openurl', 'booted', 'http://localhost:8099/none']); setTimeout(() => execFileSync('xcrun', ['simctl', 'openurl', 'booted', 'http://localhost:8099/']), 8000); } });
setTimeout(() => { console.log('too long'); busy.forEach((x) => x.kill()); process.exit(1); }, 420000);
