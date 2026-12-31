import { Loop, clamp, fillWindow, words } from 'syndroo';
import { Door, ModFrame, ModKind, type ModOf, color, enter, group, map, modFile, num, run, text, within } from 'syndroo/mods';

// ---- what a mod may bring ----
interface Me { x: number; y: number }
interface Game { readonly time: number; say(words: string): void }

const DROP = group(
  { name: text(20), points: num(-20, 20, true), color: color() },
  { speed: num(20, 400), step: run<(game: Game, me: Me, dt: number) => void>(), caught: run<(game: Game) => void>() },
);
const STARS = new ModKind({ call: 'Stars', api: 1, parts: { drops: map(DROP, 8, ['star']) } });

// ---- the game, inside of the frame ----
function play(door: Door, mods: ModOf<typeof STARS>[]): void {
  const canvas = document.querySelector('canvas')!, g = canvas.getContext('2d')!;
  let k = fillWindow(canvas), time = 0, wait = 0, score = 0, hand = innerWidth / 2, said = { text: '', t: 0 };
  addEventListener('resize', () => { k = fillWindow(canvas); });
  canvas.onpointermove = canvas.onpointerdown = (e) => { hand = e.clientX; };

  // Mods get this and nothing else of the game. What they give is cut to size.
  const game: Game = Object.freeze({ get time() { return time; }, say(t: string) { said = { text: String(t).slice(0, 20), t: 1 }; } });
  type Drop = NonNullable<ModOf<typeof STARS>['drops']>[string];
  const kinds: { mod: object; id: string; is: Drop }[] = [{ mod: {}, id: 'star', is: { name: 'star', points: 1, color: '#ffd23d' } }];
  for (const mod of mods) for (const [id, is] of Object.entries(mod.drops ?? {})) kinds.push({ mod, id, is });
  let falling: { kind: (typeof kinds)[number]; me: Me }[] = [];

  new Loop((dt) => {
    const w = innerWidth, h = innerHeight;
    time += dt;
    if ((wait -= dt) < 0) { wait = 0.6; falling.push({ kind: kinds[Math.floor(Math.random() * kinds.length)], me: { x: 20 + Math.random() * (w - 40), y: -10 } }); }
    falling = falling.filter(({ kind: { mod, id, is }, me }) => {
      me.y += (is.speed ?? 130) * dt;
      if (is.step) door.run(mod, `drops.${id}.step`, () => is.step!(game, me, dt));
      me.x = within(me.x, 10, w - 10, w / 2);
      me.y = within(me.y, -50, h + 50, 0);
      if (me.y < h - 34 || me.y > h - 10 || Math.abs(me.x - hand) > 44) return me.y < h + 20;
      score += is.points;
      if (is.caught) door.run(mod, `drops.${id}.caught`, () => is.caught!(game));
      return false;
    });
    g.setTransform(k, 0, 0, k, 0, 0);
    g.fillStyle = '#26345f';
    g.fillRect(0, 0, w, h);
    for (const { kind, me } of falling) { g.fillStyle = kind.is.color; g.beginPath(); g.arc(me.x, me.y, 11, 0, 7); g.fill(); }
    g.fillStyle = '#fff';
    g.fillRect(clamp(hand, 40, w - 40) - 40, h - 24, 80, 12);
    words(g, String(score), w / 2, 34, 28, '#ffffff', '#131a33');
    if ((said.t -= dt) > 0) words(g, said.text, w / 2, h / 2, 26, '#ffd23d', '#131a33');
  }).start();
}

// ---- the page around it ----
async function page(): Promise<void> {
  const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const code = find<HTMLTextAreaElement>('code'), wrong = find('wrong');
  // This very file is the game as well.
  const script = await (await fetch(import.meta.url)).text();
  let frame: ModFrame | undefined;
  const start = (mod: string) => {
    frame?.stop();
    wrong.replaceChildren();
    frame = new ModFrame(find('game'), {
      script, title: 'Stars', html: '<canvas></canvas><style>body { margin: 0; } canvas { position: fixed; inset: 0; width: 100%; height: 100%; touch-action: none; }</style>',
      mods: mod.trim() ? [modFile('mod.js', mod)] : [],
      onProblem: (p) => {
        const li = document.createElement('li');
        li.textContent = [p.line && `${p.mod}:${p.line}`, p.at, p.text].filter(Boolean).join('  ');
        wrong.append(li);
      },
    });
  };
  find('run').onclick = () => start(code.value);
  find('none').onclick = () => start('');
  start(code.value);
}

const door = enter();
if (door) play(door, door.load(STARS));
else void page();
