// out/index.html is the whole sample. `services/meet` serves it, so that it finds its rooms there.
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '');
mkdirSync(`${here}/out`, { recursive: true });
const res = await build({ bundle: true, format: 'iife', target: ['chrome111', 'safari16.4'], minify: true, charset: 'utf8', legalComments: 'none', logLevel: 'warning', entryPoints: [`${here}/main.ts`], write: false });
writeFileSync(`${here}/out/index.html`, readFileSync(`${here}/page.html`, 'utf8').replace('{{script}}', () => res.outputFiles[0].text.trim().replace(/<\/script/gi, '<\\/script')));
console.log('built examples/duo/out');
