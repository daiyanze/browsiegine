// Turns docs/zh and docs/en into docs/out, the site https://syndroo.com on a Cloudflare Worker. Every demo is a whole program:
// what runs in the page is the very file whose source is shown under it.
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Marked } from 'marked';
import { GROUPS, PAGES, REPO, SITE, api, demoFiles, site } from './markdown.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..'), out = join(here, 'out');
const read = (...p) => readFileSync(join(here, ...p), 'utf8');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const UI = {
  zh: { lang: 'zh-CN', other: 'en', switch: 'English', dark: '深色模式', menu: '目录', source: '看这个例子的源码', open: '单独打开', next: '下一页', edit: '在 GitHub 上修改这一页', site: 'Syndroo 文档', skip: '跳到正文', licence: 'MIT 许可', copy: '复制', copied: '已复制' },
  en: { lang: 'en', other: 'zh', switch: '中文', dark: 'Dark mode', menu: 'Contents', source: 'Source of this example', open: 'Open on its own', next: 'Next', edit: 'Edit this page on GitHub', site: 'Syndroo docs', skip: 'Skip to content', licence: 'MIT licence', copy: 'Copy', copied: 'Copied' },
};

const WORDS = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->)|('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`)|\b(import|from|export|const|let|function|return|if|else|for|of|in|new|type|interface|class|extends|async|await|try|catch|throw|as|void|number|string|boolean|true|false|null|declare|readonly|get|set|static|constructor|while|continue|break)\b|\b(\d[\d_.e]*)\b/g;
const paint = (code) => {
  let html = '', at = 0;
  for (const m of code.matchAll(WORDS)) {
    html += esc(code.slice(at, m.index)) + `<i class="${m[1] ? 'c' : m[2] ? 's' : m[3] ? 'k' : 'n'}">${esc(m[0])}</i>`;
    at = m.index + m[0].length;
  }
  return html + esc(code.slice(at));
};
const pre = (code, lang) => `<pre tabindex="0"><code>${/^(ts|js|html|json|css)$/.test(lang) ? paint(code) : esc(code)}</code></pre>`;
const slug = (s) => s.toLowerCase().replace(/<[^>]+>|[`'’]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');

function apiPage() {
  let html = '';
  /** What two entrances have is linked where it comes first. */
  const seen = new Set();
  for (const { title, parts } of api()) {
    html += `<h2 id="${slug(title)}">${title}</h2>`;
    for (const { name, about, code, file } of parts) {
      html += `<section class="api"><h3${seen.has(name) ? '' : ` id="${name}"`}>${name}</h3>${about ? `<p lang="en">${esc(about).replace(/`([^`]+)`/g, '<code>$1</code>')}</p>` : ''}${pre(code, 'ts')}<p class="from"><a href="${REPO}/blob/main/${file}">${file}</a></p></section>`;
      seen.add(name);
    }
  }
  return html;
}

function demo(name, lang, caption, open) {
  const t = UI[lang];
  return `<figure class="demo" id="demo-${name}"><iframe src="../demos/${name}.${lang}.html" title="${esc(caption)}" loading="lazy"></iframe><figcaption>${esc(caption)} <a href="../demos/${name}.${lang}.html">${t.open}</a></figcaption><details${open ? ' open' : ''}><summary>${t.source}</summary>${demoFiles(name, lang).map(([f, code]) => `<p class="file">${f}</p>${pre(code, f.split('.')[1])}`).join('')}</details></figure>`;
}

function render(lang, name) {
  const heads = [];
  const md = new Marked({ renderer: {
    heading({ tokens, depth }) {
      const text = this.parser.parseInline(tokens), id = slug(text);
      if (depth === 2) heads.push([id, text]);
      return depth === 1 ? `<h1>${text}</h1>` : `<h${depth} id="${id}">${text} <a class="here" href="#${id}" aria-label="#">#</a></h${depth}>`;
    },
    code({ text, lang: l }) { return pre(text, (l ?? '').split(' ')[0]); },
    table(t) {
      const row = (cells, tag) => `<tr>${cells.map((c) => `<${tag}>${this.parser.parseInline(c.tokens)}</${tag}>`).join('')}</tr>`;
      return `<div class="scroll"><table><thead>${row(t.header, 'th')}</thead><tbody>${t.rows.map((r) => row(r, 'td')).join('')}</tbody></table></div>`;
    },
  } });
  const text = read(lang, `${name}.md`).replace(/^<!-- given:[\s\S]*?-->\n/gm, '');
  let html = md.parse(text)
    .replace(/<p>::demo (\S+)( open)? ([^<]*)<\/p>/g, (_, n, o, c) => demo(n, lang, c.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&'), !!o))
    .replace(/<p>::api<\/p>/, () => apiPage())
    .replace(/href="(\w+)\.md(#[^"]*)?"/g, (_, p, h) => { if (!PAGES.includes(p)) throw new Error(`${lang}/${name}: no page ${p}`); return `href="${p}.html${h ?? ''}"`; });
  if (html.includes('::')) throw new Error(`${lang}/${name}: something was not filled in`);
  return { html, heads, title: /<h1>(.*?)<\/h1>/.exec(html)[1].replace(/<[^>]+>/g, ''), about: /^<p>(.*?)<\/p>/ms.exec(html.slice(html.indexOf('</h1>') + 5).trim())?.[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ') ?? '' };
}

/** The name in blocks, as the engine would see it. */
const LETTERS = { s: ['00', '11', '10', '01', '11'], y: ['000', '101', '101', '011', '001', '110'], n: ['000', '111', '101', '101', '101'], d: ['001', '011', '101', '101', '011'], r: ['00', '11', '10', '10', '10'], o: ['000', '111', '101', '101', '111'] };
function logo() {
  let x = 0, d = '';
  for (const c of 'syndroo') { const l = LETTERS[c]; l.forEach((row, y) => [...row].forEach((k, i) => { if (k === '1') d += `M${x + i} ${y}h1v1h-1z`; })); x += l[0].length + 1; }
  return `<svg class="logo" viewBox="0 0 ${x - 1} 6" aria-hidden="true" shape-rendering="crispEdges"><path d="${d}"/></svg>`;
}

const HOPPER = ['.ooooooo.', 'oaaaaaaao', 'owwwwwwwo', 'oaawkawko', 'oaawkawko', 'oaapaaapo', 'oaaaaaaao', '.oaaoaao.', '.ooo.ooo.'];
const INKS = { o: '#0b0f1a', a: '#8fa3d9', w: '#f7f9ff', k: '#0b0f1a', p: '#ff7aa8' };
const hopper = () => `<svg class="hopper" viewBox="0 0 9 9" aria-hidden="true" shape-rendering="crispEdges">${Object.entries(INKS).map(([c, fill]) => `<path fill="${fill}" d="${HOPPER.map((row, y) => [...row].map((k, x) => (k === c ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('')}"/>`).join('')}</svg>`;

const MOON = '<svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/></svg>';
const SUN = '<svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.500"/><path d="M12 1.500v3M12 19.500v3M1.500 12h3M19.500 12h3M4.600 4.600l2.100 2.100M17.300 17.300l2.100 2.100M4.600 19.400l2.100-2.100M17.300 6.700l2.100-2.100"/></svg>';

function shell(lang, name, page, titles) {
  const t = UI[lang], n = PAGES.indexOf(name), next = PAGES[n + 1];
  const nav = GROUPS.map((g) => `<p>${g[lang]}</p><ul>${g.pages.map((p) => `<li><a href="${p}.html"${p === name ? ' aria-current="page"' : ''}>${titles[p]}</a>${p === name && name !== 'index' && page.heads.length > 1 ? `<ul>${page.heads.map(([id, h]) => `<li><a href="#${id}">${h}</a></li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>`).join('');
  return `<!doctype html>
<html lang="${t.lang}" data-hop="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${name === 'index' ? t.site : `${page.title} | ${t.site}`}</title>
<meta name="description" content="${page.about.replace(/"/g, '&quot;')}">
<link rel="canonical" href="${SITE}/${lang}/${name === 'index' ? '' : name}">
<link rel="alternate" hreflang="${UI[t.other].lang}" href="../${t.other}/${name}.html">
<link rel="alternate" type="text/markdown" href="${name}.md">
<link rel="icon" href="../favicon.ico" sizes="32x32">
<link rel="icon" href="../favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="../apple-touch-icon.png">
<link rel="stylesheet" href="../style.css">
<script>try { const t = localStorage.getItem('syndroo-theme'); if (t) document.documentElement.dataset.theme = t; } catch {}</script>
</head>
<body class="${name === 'index' ? 'home' : ''}">
<a class="skip" href="#main">${t.skip}</a>
<header><a class="name" href="index.html" aria-label="Syndroo"><img src="../favicon.svg" width="34" height="34" alt="">${logo()}</a><a class="lang" lang="${UI[t.other].lang}" href="../${t.other}/${name}.html">${t.switch}</a><a href="${REPO}">GitHub</a><button id="dark" type="button" aria-label="${t.dark}" title="${t.dark}">${MOON}${SUN}</button></header>
<div class="cols">
<nav aria-label="${t.menu}"><details open><summary>${t.menu}</summary>${nav}</details></nav>
<main id="main">
${name === 'index' ? `<img class="tree" src="../icon.svg" width="96" height="96" alt="">${hopper()}` : ''}${page.html}
<footer>${next ? `<a class="next" href="${next}.html">${t.next}${lang === 'zh' ? '：' : ': '}${titles[next]}</a>` : ''}<p><a href="${REPO}/edit/main/docs/${lang}/${name}.md">${t.edit}</a> <a href="${REPO}/blob/main/LICENSE">${t.licence}</a></p></footer>
</main>
</div>
<script>var copy=${JSON.stringify([t.copy, t.copied])}</script>
<script src="../site.js"></script>
${name === 'index' ? '<script src="../eye.js"></script>\n' : ''}</body>
</html>
`;
}

rmSync(out, { recursive: true, force: true });
for (const d of ['zh', 'en', 'demos']) mkdirSync(join(out, d), { recursive: true });
for (const lang of ['zh', 'en']) {
  const pages = Object.fromEntries(PAGES.map((p) => [p, render(lang, p)]));
  const titles = Object.fromEntries(PAGES.map((p) => [p, p === 'index' ? { zh: '首页', en: 'Home' }[lang] : pages[p].title]));
  for (const p of PAGES) writeFileSync(join(out, lang, `${p}.html`), shell(lang, p, pages[p], titles));
}
// The same pages for AI assistants.
for (const [f, text] of site()) writeFileSync(join(out, f), text);

const bundle = { bundle: true, format: 'iife', target: ['chrome111', 'safari16.4'], minify: true, charset: 'utf8', legalComments: 'none', logLevel: 'warning', absWorkingDir: root };
const demos = readdirSync(join(here, 'demos')).filter((f) => f.endsWith('.ts')).map((f) => f.slice(0, -3));
await build({ ...bundle, format: 'esm', legalComments: 'linked', entryPoints: demos.map((d) => join(here, 'demos', `${d}.ts`)), outdir: join(out, 'demos') });
for (const d of demos) for (const lang of ['zh', 'en']) {
  let body = '<canvas></canvas>';
  try { body = read('demos', `${d}.html`).replace(/\{\{([^|}]*)\|([^}]*)\}\}/g, lang === 'en' ? '$1' : '$2'); } catch { /* A canvas is all it needs. */ }
  writeFileSync(join(out, 'demos', `${d}.${lang}.html`), `<!doctype html>
<html lang="${UI[lang].lang}">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${d}</title>
<style>html, body { margin: 0; } canvas { position: fixed; inset: 0; width: 100%; height: 100%; touch-action: none; }</style>
${body.trim()}
<script type="module" src="${d}.js"></script>
</html>
`);
}
await build({ ...bundle, entryPoints: [join(here, 'site.ts'), join(here, 'eye.ts')], outdir: out });
await build({ ...bundle, entryPoints: [join(root, 'examples/hop/main.ts')], outfile: join(out, 'hop.js') });
// For trying the engine on a real phone. No page leads there.
await build({ ...bundle, format: 'esm', entryPoints: { check: join(root, 'test/phone/page.ts'), 'check-mod': join(root, 'test/phone/mod.ts'), speed: join(root, 'test/phone/speed.ts') }, outdir: out });
cpSync(join(root, 'test/phone/page.html'), join(out, 'check.html'));
cpSync(join(root, 'test/phone/speed.html'), join(out, 'speed.html'));
cpSync(join(here, 'style.css'), join(out, 'style.css'));
cpSync(join(here, 'demos/files'), join(out, 'demos/files'), { recursive: true });
cpSync(join(here, 'icon'), out, { recursive: true });
// The same for a few phones on one Wi-Fi. `MEET=https://… bun run docs` says where `services/meet` is.
await build({ ...bundle, format: 'esm', define: { MEET: JSON.stringify(process.env.MEET ?? '') }, entryPoints: { lan: join(root, 'test/phone/lan.ts') }, outdir: out });
cpSync(join(root, 'test/phone/lan.html'), join(out, 'lan.html'));
writeFileSync(join(out, 'index.html'), `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Syndroo</title>
<link rel="icon" href="favicon.ico" sizes="32x32">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<script>location.replace(/^zh/i.test(navigator.language) ? 'zh/index.html' : 'en/index.html')</script>
<p><a href="zh/index.html" lang="zh-CN">中文文档</a></p>
<p><a href="en/index.html">English docs</a></p>
</html>
`);
// Without this page a wrong address would get an empty answer.
writeFileSync(join(out, '404.html'), `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Not found | Syndroo</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>:root { color-scheme: light dark; } body { font: 1.1rem/1.6 system-ui, sans-serif; margin: 15vh auto; padding: 0 1.5rem; max-width: 30rem; }</style>
<h1>404</h1>
<p lang="zh-CN">没有这一页。<a href="/zh/">去中文文档</a></p>
<p>There is no such page. <a href="/en/">Go to the English docs</a></p>
</html>
`);
// Search engines are to find the docs only at SITE, not at what is on trial under it, such as staging.syndroo.com.
writeFileSync(join(out, '_headers'), 'https://:preview.syndroo.com/*\n  X-Robots-Tag: noindex\n');
console.log('built docs/out');
