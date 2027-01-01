// `npx syndroo new`: the command makes a game out of the package for npm, and that game passes its type
// check, is built and can be played. Installs nothing from the net. Needs `bun run package`.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/node22/lib/node_modules/playwright/index.mjs');

let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || extra === '' ? '' : `  ${extra}`}`); };
const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'syndroo-new-')));
const home = join(dir, 'engine');
mkdirSync(home);
execFileSync('tar', ['-xzf', resolve('dist/npm/engine.tgz'), '-C', home, '--strip-components=1']);
mkdirSync(join(home, 'node_modules'));
symlinkSync(resolve('node_modules/three'), join(home, 'node_modules/three'));
/** The command as npm runs it, in Node. */
const make = (args, env = {}) => { const r = spawnSync('node', [join(home, 'bin/syndroo.js'), ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, npm_config_user_agent: '', ...env } }); return { ok: r.status === 0, said: r.stdout + r.stderr }; };
const files = (at) => readdirSync(join(dir, at), { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath ?? f.path, f.name));

const browser = await chromium.launch();
let dev;
try {
  for (const [folder, lang] of [['my-game', 'en'], ['Tom & "Ann" 星', 'zh']]) {
    const made = make(['new', folder, '--lang', lang, '--no-install']);
    check(`${lang}: the command makes a game`, made.ok && made.said.includes('npm run dev'), made.said);
    const all = files(folder), left = all.filter((f) => /\{\{|\}\}|__[A-Z]+__/.test(readFileSync(f, 'utf8')));
    check(`${lang}: everything is filled in`, all.length === 10 && existsSync(join(dir, folder, '.gitignore')) && !left.length, `${all.length} files, ${left.join(' ')}`);
    if (lang === 'en') check('en: there is no Chinese in it', !all.some((f) => /\p{Script=Han}/u.test(readFileSync(f, 'utf8'))));
    const pkg = JSON.parse(readFileSync(join(dir, folder, 'package.json'), 'utf8'));
    check(`${lang}: it asks for this version of the engine, under a name that npm takes`, pkg.dependencies.syndroo === `^${version}` && /^[a-z0-9][a-z0-9-]*$/.test(pkg.name), JSON.stringify(pkg));

    // What installing would bring.
    mkdirSync(join(dir, folder, 'node_modules'));
    symlinkSync(home, join(dir, folder, 'node_modules/syndroo'), 'junction');
    for (const tool of ['esbuild', 'typescript', '.bin']) symlinkSync(resolve('node_modules', tool), join(dir, folder, 'node_modules', tool), 'junction');
    const built = spawnSync('npm', ['run', 'build'], { cwd: join(dir, folder), encoding: 'utf8' });
    check(`${lang}: it passes its type check and is built`, built.status === 0 && existsSync(join(dir, folder, 'public/main.js')), built.stdout + built.stderr);
  }

  const types = { html: 'text/html', js: 'text/javascript', css: 'text/css' };
  const server = createServer((req, res) => {
    const [, folder, file] = decodeURIComponent(req.url).split('/'), at = join(dir, folder, 'public', file || 'index.html');
    res.writeHead(existsSync(at) ? 200 : 404, { 'content-type': types[at.split('.').pop()] });
    res.end(existsSync(at) ? readFileSync(at) : '');
  });
  await new Promise((r) => server.listen(0, r));
  const wrong = [];
  const open = async (folder, how, time) => {
    const page = await (await browser.newContext(how)).newPage();
    page.setDefaultTimeout(15000);
    if (time) await page.clock.install({ time });
    page.on('pageerror', (e) => wrong.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') wrong.push(m.text()); });
    await page.goto(`http://localhost:${server.address().port}/${encodeURIComponent(folder)}/`);
    if (time) await page.clock.pauseAt(time + 5000);
    return page;
  };
  const until = (page, what) => page.waitForFunction(what, null, { timeout: 15000 }).then(() => true, () => false);
  const screen = (name) => `document.body.dataset.screen === '${name}'`;
  mkdirSync('test/out', { recursive: true });
  {
    // Its clock only goes on when told to, so every run is the same round and nobody has to wait for a rock.
    const page = await open('my-game', { viewport: { width: 1000, height: 640 } }, 1e12);
    const on = (ms) => page.clock.runFor(ms), now = () => page.evaluate(() => [document.body.dataset.screen, +document.querySelector('#score').textContent]);
    await on(100);
    await page.screenshot({ path: 'test/out/new-title.png' });
    await page.keyboard.press('Enter');
    await on(100);
    check('with keys: Enter starts a round', (await now())[0] === 'play');
    await page.keyboard.press('p');
    check('P pauses it', (await now())[0] === 'paused');
    await page.click('#on');
    // The first star is up on the right: a while at a slant, then straight on.
    await page.keyboard.down('ArrowRight');
    await page.keyboard.down('ArrowUp');
    await on(430);
    await page.keyboard.up('ArrowUp');
    await on(450);
    await page.keyboard.up('ArrowRight');
    await page.screenshot({ path: 'test/out/new-play.png' });
    check('the arrow keys walk to the first star', `${await now()}` === 'play,1', `${await now()}`);
    for (let i = 0; i < 90 && (await now())[0] === 'play'; i++) await on(1000);
    check('a rock ends the round, and the best is kept', (await now())[0] === 'done' && await page.evaluate(() => JSON.parse(localStorage.getItem('my-game.best')).score) >= 1, `${await now()}`);
    await page.screenshot({ path: 'test/out/new-done.png' });
    await page.click('#again');
    await on(100);
    check('another round begins', `${await now()}` === 'play,0', `${await now()}`);
  }
  {
    const page = await open('Tom & "Ann" 星', { viewport: { width: 740, height: 360 }, hasTouch: true, isMobile: true });
    check('the name of the folder is the title, whatever is in it', await page.textContent('h1') === 'Tom & "Ann" 星' && await page.title() === 'Tom & "Ann" 星');
    await page.tap('#start');
    check('with a finger: the button starts a round and the thumbs are there', await until(page, screen('play')) && await page.isVisible('#pad button'));
    await page.screenshot({ path: 'test/out/new-phone.png' });
  }
  check('nothing went wrong in the page', !wrong.length, wrong.join(' | '));
  server.close();

  {
    const at = join(dir, 'my-game');
    rmSync(join(at, 'public/main.js'));
    // Its own free port. esbuild stops when its input ends, so that stays open.
    dev = spawn('node_modules/.bin/esbuild', [...JSON.parse(readFileSync(join(at, 'package.json'), 'utf8')).scripts.dev.split(' ').slice(1), '--serve=127.0.0.1:0'], { cwd: at, stdio: ['pipe', 'pipe', 'pipe'] });
    const url = await new Promise((done) => { let said = ''; for (const s of [dev.stdout, dev.stderr]) s.on('data', (d) => { said += d; const m = /http:\/\/[\d.:]+\//.exec(said); if (m) done(m[0]); }); setTimeout(() => done(''), 15000); });
    const page = await browser.newPage();
    if (url) await page.goto(url);
    await until(page, screen('title'));
    await page.evaluate(() => { window.before = true; });
    writeFileSync(join(at, 'src/rules.ts'), `${readFileSync(join(at, 'src/rules.ts'), 'utf8')}\n(globalThis as any).changed = true;\n`);
    check('while developing, a change opens the page again', !!url && await until(page, 'window.changed && !window.before'), url || 'no address');
  }

  const was = readFileSync(join(dir, 'my-game/src/main.ts'), 'utf8');
  check('a folder with something in it is left alone', !make(['new', 'my-game', '--no-install']).ok && readFileSync(join(dir, 'my-game/src/main.ts'), 'utf8') === was);
  check('a wrong command says how to do it', ['', 'new', 'old x', 'new a b', 'new a --lang fr', 'new a --what'].every((a) => { const r = make(a.split(' ').filter(Boolean)); return r.ok === !a && r.said.includes('npx syndroo@latest new'); }) && !existsSync(join(dir, 'a')));
  check('it goes on with the package manager one came with', make(['new', 'by-bun', '--lang', 'en', '--no-install'], { npm_config_user_agent: 'bun/1.4.5 npm/? node/v24' }).said.includes('bun run dev') && readFileSync(join(dir, 'by-bun/README.md'), 'utf8').includes('bun run dev'));
} finally {
  dev?.kill();
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
process.exit(failures ? 1 : 0);
