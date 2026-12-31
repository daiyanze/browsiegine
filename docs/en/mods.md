# Mods

Players change your game with files of their own: other numbers, or new weapons, foes and rules. You only say what the game opens up. Reading the files, checking them, shutting them in and saying what is wrong is done by the engine. It is imported on its own from `syndroo/mods`, so a game without mods does not carry it.

::demo mods Change the code on the right and run it. Make a mistake on purpose and see how it tells you where

## Saying what is open

```ts
import { ModKind, color, group, map, num, run, texts, type ModOf } from 'syndroo/mods';

interface Game { heal(hp: number): void }            // what mods are given, up to you

const STARS = new ModKind({
  call: 'Stars',                                     // a mod says Stars.mod({ ... })
  api: 1,
  parts: {
    drops: map(group(
      { name: texts(20), points: num(-20, 20, true), color: color() },   // must be there
      { speed: num(20, 400), caught: run<(game: Game) => void>() },      // can be left out
    ), 8, ['star']),                                 // at most 8, and star is the game's own
  },
});
type StarsMod = ModOf<typeof STARS>;                 // the type comes for free
```

| Shape | What it is |
|---|---|
| `num`, `flag`, `color`, `pick` | A number in a range, true or false, a colour such as `#ff4d4d`, one of a few |
| `text`, `texts` | A text; or one for each language, which `textIn` picks from |
| `list`, `map` | Many of the same; things that the mod gives ids of its own |
| `group` | A few fixed keys. Any other key is a fault |
| `run` | A function, which only a `.js` mod can have |

Every mod has `api`, `id`, `version` and `name`, and may have `about` and `author`. You do not declare those. Rules such as two numbers that have to go together belong in `check`.

## What a mod looks like

One that only changes numbers can be a JSON file. One that does something is a script:

```js
Stars.mod({
  api: 1,
  id: 'gold-rush',
  version: '1.0.0',
  name: { zh: '淘金', en: 'Gold rush' },
  drops: {
    nugget: { name: 'Nugget', points: 5, color: '#ffcc00', caught(game) { game.heal(1); } },
  },
});
```

## On the page

The game and its mods run together in a frame that is cut off, so the page hands it the code of the whole game. Bundle the game into one file first.

<!-- given: declare const box: HTMLElement; declare const input: HTMLInputElement; declare function show(text: string): void; -->
```ts
import { ModFileError, ModFrame, readModFile } from 'syndroo/mods';

const script = await (await fetch('game.js')).text();

input.onchange = async () => {
  try {
    const mod = await readModFile(input.files![0]);
    const frame = new ModFrame(box, {
      script, mods: [mod], html: '<canvas></canvas>',
      data: { lang: 'en', best: 1200 },
      onSay: (said) => console.log(said),            // what the game says, such as a result
      onProblem: (p) => {
        show(`${p.mod} ${p.line ?? ''} ${p.at} ${p.text}`);
        if (p.why === 'stuck') frame.stop();
      },
    });
  } catch (e) {
    if (e instanceof ModFileError) show(e.why);      // big, empty or kind
  }
};
```

`box` needs a size of its own, and the frame fills it. There can be several mods at once. For code that is written on the page, use `modFile('mod.js', code)`.

## In the game

<!-- given: import { ModKind, group, map, num, run } from 'syndroo/mods'; interface Game { heal(hp: number): void } declare const game: Game; const STARS = new ModKind({ call: 'Stars', api: 1, parts: { drops: map(group({ points: num(0, 9) }, { caught: run<(game: Game) => void>() }), 8) } }); -->
```ts
import { enter } from 'syndroo/mods';

const door = enter<{ lang: string; best: number }>();     // null outside of the frame
const mods = door ? door.load(STARS) : [];                // only those without a fault

for (const mod of mods) for (const [id, drop] of Object.entries(mod.drops ?? {})) {
  door!.run(mod, `drops.${id}.caught`, () => drop.caught?.(game));
}
door?.say({ score: 30 });                                 // arrives at onSay of the page
```

- Call every function of a mod through `door.run`. If it throws, the page is told the place and the line, that function is not called again, and the game goes on.
- A mod with a fault is only left out. The others still play.
- Give mods one small object, never the whole game. Keep the numbers they hand you in range with `within`.
- Nothing can be kept in the frame: `keep` forgets when it closes. Hand results to the page with `door.say` and keep them there.
- Pictures, sounds and fonts cannot be loaded from an address. Fetch them on the page and pass them in as a `Blob` through `data`.

## Versions

When a change breaks older mods, raise `api` by one. While older ones still work, say so with `since`: `api: 3, since: 2` takes versions 2 and 3. With a wrong version, the author is only told whether the mod or the game is too old.

## How far it is shut in

- A mod cannot read your page, its cookies or what the site keeps. It cannot make ordinary network requests, open windows, or turn the frame into another page.
- For that last one, no other frame on the page can open a new address once `ModFrame` was used. List what you need in `frames`, such as `frames: ['https://www.youtube.com']`.
- Browsers have no way yet to forbid WebRTC, so a mod could still send out what is in the frame. Never put a key or anything private in `data`.
- Mods share the frame with the game. They can change it, and can speak in its name. Check everything that `onSay` gets, and do not use results for rankings or prizes.
- When a mod loops forever and the browser runs the frame on its own, you get `stuck` after 8 seconds, can close it and start again. If the new frame gets `stuck` as well, ask the player to close the page and come back. Otherwise the whole page stands still and can only be closed. That is so in Safari
- When the game itself fails, Safari only says `Script error.` For mods you get the text and the line everywhere.
- If your site has a content security policy, it has to allow inline scripts, or the game in the frame will not start. Better allow `data:` scripts too: only then can Safari say what is wrong with a mod.
