const { webkit } = await import(process.argv[2]);
const P = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob: data:";
const inner = `
const up = parent, say = (k, v) => up.postMessage([k, v], '*');
const D = (e) => e && { m: String(e.message ?? e), line: e.line, col: e.column, src: e.sourceURL, stack: e.stack };
let what = '';
addEventListener('error', (e) => say(what + ' EVENT', { m: e.message, f: e.filename, l: e.lineno, err: D(e.error) }));
addEventListener('unhandledrejection', (e) => say(what + ' REJ', D(e.reason)));
const bad = 'const a = 1;\\nconst b = ;', boom = 'const a = 1;\\nnope();', late = 'window.fn = () => {\\n  return nope;\\n};', timer = 'setTimeout(() => {\\n  oh();\\n}, 5);', prom = '(async () => {\\n throw new Error("async"); })();';
const all = { bad, boom, late, timer, prom }, wrap = (t, n) => '(function () { ' + t + '\\n})();' + (n ? '\\n//# sourceURL=syndroo-mod-1.js' : '');
const inline = (t) => { const s = document.createElement('script'); s.textContent = t; document.head.append(s); };
const src = (u) => new Promise((f) => { const s = document.createElement('script'); s.onload = s.onerror = f; s.src = u; document.head.append(s); });
const ways = {
  inlineNamed: (t) => inline(wrap(t, 1)), inlinePlain: (t) => inline(wrap(t)),
  evalNamed: (t) => { try { (0, eval)(wrap(t, 1)); } catch (e) { say(what + ' CAUGHT', D(e)); } },
  fnNamed: (t) => { try { new Function(t + '\\n//# sourceURL=syndroo-mod-1.js')(); } catch (e) { say(what + ' CAUGHT', D(e)); } },
  blob: (t) => src(URL.createObjectURL(new Blob([wrap(t)], { type: 'text/javascript' })) + '#syndroo-mod-1.js'),
  data: (t) => src('data:text/javascript,' + encodeURIComponent(wrap(t)) + '#syndroo-mod-1.js'),
};
(async () => { for (const [w, f] of Object.entries(ways)) for (const [k, t] of Object.entries(all)) {
  what = w + ' ' + k; window.fn = null; await f(t); await new Promise((f) => setTimeout(f, 40));
  if (k === 'late') { try { window.fn(); } catch (e) { say(what + ' CALLED', D(e)); } }
} say('end', 1); })();`;
const b = await webkit.launch(), p = await b.newPage(); console.log(b.version());
await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body>' }));
await p.goto('https://game.test/');
const r = await p.evaluate(([P, inner]) => new Promise((ok) => { const got = []; addEventListener('message', (e) => { got.push(e.data); if (e.data[0] === 'end') ok(got); }); setTimeout(() => ok(got), 20000);
  const f = document.createElement('iframe'); f.setAttribute('sandbox', 'allow-scripts'); f.srcdoc = `<!doctype html><head><meta http-equiv="Content-Security-Policy" content="${P}"><script>${inner}</script></head><body>`; document.body.append(f); }), [P, inner]);
for (const x of r) console.log('GOT', JSON.stringify(x));
await b.close();
