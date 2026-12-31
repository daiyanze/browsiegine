// Turns docs/zh and docs/en into docs/out, the site https://syndroo.com on a Cloudflare Worker. Every demo is a whole program:
// what runs in the page is the very file whose source is shown under it.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Marked } from 'marked';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..'), out = join(here, 'out');
const REPO = 'https://github.com/daiyanze/syndroo';
const SITE = 'https://syndroo.com';
const read = (...p) => readFileSync(join(here, ...p), 'utf8');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const PAGES = ['index', 'start', 'rules', 'controls', 'sense', 'sound', 'save', 'draw', 'ball', 'grid', 'solid', 'page', 'lan', 'api', 'help'];
const GROUPS = { zh: [['开始', 0, 3], ['通用部分', 3, 8], ['世界', 8, 12], ['一起玩', 12, 13], ['查阅', 13, 15]], en: [['Begin', 0, 3], ['For every game', 3, 8], ['Worlds', 8, 12], ['Together', 12, 13], ['Look up', 13, 15]] };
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

/** Every part with its comments, straight from the source, so that it is never out of date. */
function api(lang) {
  const dir = mkdtempSync(join(tmpdir(), 'api-'));
  execFileSync(join(root, 'node_modules/.bin/tsc'), ['--noEmit', 'false', '--declaration', '--emitDeclarationOnly', '--stripInternal', '--rootDir', root, '--outDir', dir], { cwd: root });
  const names = (file) => {
    const text = readFileSync(join(root, 'src', file), 'utf8'), from = new Map();
    for (const [, list, f] of text.matchAll(/export (?:type )?\{([^}]+)\} from '\.\/(\w+)'/g)) from.set(f, [...(from.get(f) ?? []), ...list.split(',').map((s) => s.trim())]);
    return from;
  };
  let html = '';
  for (const [title, index, sub] of [['syndroo', 'index.ts', ''], ['syndroo/solid', 'solid/index.ts', 'solid/'], ['syndroo/solid/webgpu', 'solid/webgpu.ts', 'solid/'], ['syndroo/lan', 'lan/index.ts', 'lan/']]) {
    html += `<h2 id="${slug(title)}">${title}</h2>`;
    for (const [f, list] of names(index)) {
      const text = readFileSync(join(dir, 'src', sub, `${f}.d.ts`), 'utf8');
      for (const name of list) {
        const m = new RegExp(`((?:^/\\*\\*(?:(?!\\*/)[\\s\\S])*\\*/\\n)?)^export (?:declare )?(?:class|function|const|interface|type) ${name}\\b[\\s\\S]*?(?=\\n(?:export|/\\*\\*|declare|interface|type|import)|$(?![\\s\\S]))`, 'm').exec(text);
        if (!m) throw new Error(`no declaration of ${name} in ${f}`);
        const code = m[0].slice(m[1].length).replace(/(?:^ +\/\*\*(?:(?!\*\/)[\s\S])*\*\/\n)?^ +private [^\n]*(?:\{[\s\S]*?^ {4}\})?[^\n]*\n/gm, '').replace(/export (declare )?/, '').replace(/^( +)/gm, (s) => ' '.repeat(s.length / 2 | 0) + (s.length % 2 ? ' ' : '')).trim();
        const about = m[1].replace(/^\/\*\*|\*\/\s*$/g, '').replace(/^\s*\* ?/gm, '').trim();
        html += `<section class="api"><h3 id="${name}">${name}</h3>${about ? `<p lang="en">${esc(about).replace(/`([^`]+)`/g, '<code>$1</code>')}</p>` : ''}${pre(code, 'ts')}<p class="from"><a href="${REPO}/blob/main/src/${sub}${f}.ts">src/${sub}${f}.ts</a></p></section>`;
      }
    }
  }
  rmSync(dir, { recursive: true });
  return html;
}

function demo(name, lang, caption, open) {
  const files = readdirSync(join(here, 'demos')).filter((f) => f.startsWith(`${name}.`)).sort().reverse();
  const t = UI[lang];
  return `<figure class="demo" id="demo-${name}"><iframe src="../demos/${name}.${lang}.html" title="${esc(caption)}" loading="lazy"></iframe><figcaption>${esc(caption)} <a href="../demos/${name}.${lang}.html">${t.open}</a></figcaption><details${open ? ' open' : ''}><summary>${t.source}</summary>${files.map((f) => `<p class="file">${f}</p>${pre(read('demos', f).replace(/\{\{([^|}]*)\|([^}]*)\}\}/g, lang === 'en' ? '$1' : '$2').trim(), f.split('.')[1])}`).join('')}</details></figure>`;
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
    .replace(/<p>::api<\/p>/, () => api(lang))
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
  const nav = GROUPS[lang].map(([g, a, b]) => `<p>${g}</p><ul>${PAGES.slice(a, b).map((p) => `<li><a href="${p}.html"${p === name ? ' aria-current="page"' : ''}>${titles[p]}</a>${p === name && name !== 'index' && page.heads.length > 1 ? `<ul>${page.heads.map(([id, h]) => `<li><a href="#${id}">${h}</a></li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>`).join('');
  return `<!doctype html>
<html lang="${t.lang}" data-hop="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${name === 'index' ? t.site : `${page.title} | ${t.site}`}</title>
<meta name="description" content="${page.about.replace(/"/g, '&quot;')}">
<link rel="canonical" href="${SITE}/${lang}/${name === 'index' ? '' : name}">
<link rel="alternate" hreflang="${UI[t.other].lang}" href="../${t.other}/${name}.html">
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
await build({ ...bundle, entryPoints: [join(root, 'test/phone/page.ts')], outfile: join(out, 'check.js') });
cpSync(join(root, 'test/phone/page.html'), join(out, 'check.html'));
cpSync(join(here, 'style.css'), join(out, 'style.css'));
cpSync(join(here, 'icon'), out, { recursive: true });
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
