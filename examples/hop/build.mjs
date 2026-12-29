// out/index.html is a page to try the sample on, out/extension/ starts it on any other page.
import { build } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '');
const out = `${here}/out`;
rmSync(out, { recursive: true, force: true });
mkdirSync(`${out}/extension`, { recursive: true });
const res = await build({ bundle: true, format: 'iife', target: ['chrome111', 'safari16.4'], minify: true, charset: 'utf8', legalComments: 'none', logLevel: 'warning', entryPoints: [`${here}/main.ts`], write: false });
const script = res.outputFiles[0].text;
const cloud = (hue, sat, w, h) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="hsl(${hue},${sat}%,66%)"/><g fill="#fff" fill-opacity=".92"><ellipse cx="${w * 0.5}" cy="${h * 0.62}" rx="${w * 0.32}" ry="${h * 0.15}"/><circle cx="${w * 0.4}" cy="${h * 0.5}" r="${h * 0.18}"/><circle cx="${w * 0.56}" cy="${h * 0.44}" r="${h * 0.22}"/></g></svg>`)}`;
const page = readFileSync(`${here}/page.html`, 'utf8')
  .replace(/\{\{pic:([\d,]+)\}\}/g, (_, n) => cloud(...n.split(',').map(Number)))
  .replace('{{script}}', () => script.trim().replace(/<\/script/gi, '<\\/script'));
writeFileSync(`${out}/index.html`, page);
const ext = `${out}/extension`;
writeFileSync(`${ext}/hop.js`, script);
writeFileSync(`${ext}/background.js`, "chrome.action.onClicked.addListener((tab) => chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['hop.js'] }).catch(() => {}));\n");
writeFileSync(`${ext}/manifest.json`, JSON.stringify({
  manifest_version: 3, name: '网页跳平台（引擎样例）', version: '0.1.0', minimum_chrome_version: '111',
  permissions: ['activeTab', 'scripting'], background: { service_worker: 'background.js' }, action: { default_title: '开始或退出' },
}, null, 2) + '\n');
console.log('built examples/hop/out');
