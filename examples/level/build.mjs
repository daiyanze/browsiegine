// out/index.html is the whole sample in one file. It can be opened from the disk.
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '');
const bundle = async (file) => (await build({ bundle: true, format: 'iife', target: ['chrome111', 'safari16.4'], minify: true, charset: 'utf8', legalComments: 'none', logLevel: 'warning', entryPoints: [file], write: false })).outputFiles[0].text.trim().replace(/<\/script/gi, '<\\/script');
const [hop, script] = await Promise.all([bundle(`${here}/../hop/main.ts`), bundle(`${here}/main.ts`)]);
mkdirSync(`${here}/out`, { recursive: true });
writeFileSync(`${here}/out/index.html`, readFileSync(`${here}/page.html`, 'utf8').replace('{{hop}}', () => hop).replace('{{script}}', () => script));
console.log('built examples/level/out');
