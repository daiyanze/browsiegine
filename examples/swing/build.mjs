// out/index.html is the whole sample, for the screen and for the phone. `services/meet` serves it as /swing/, beside the
// sample for two, because it has to be opened over https and needs a place where both find each other.
// Anywhere else it has to be told where the service is: `MEET=https://… bun run swing`.
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '');
const res = await build({ bundle: true, format: 'iife', target: ['chrome111', 'safari16.4'], minify: true, charset: 'utf8', legalComments: 'none', logLevel: 'warning', define: { MEET: JSON.stringify(process.env.MEET ?? '') }, entryPoints: [`${here}/main.ts`], write: false });
const page = readFileSync(`${here}/page.html`, 'utf8').replace('{{script}}', () => res.outputFiles[0].text.trim().replace(/<\/script/gi, '<\\/script'));
for (const out of [`${here}/out`, `${here}/../duo/out/swing`]) { mkdirSync(out, { recursive: true }); writeFileSync(`${out}/index.html`, page); }
console.log('built examples/swing/out');
