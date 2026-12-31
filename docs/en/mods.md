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

## Mods with friends

In [LAN play](lan.md) only the host runs the rules, but every picture and every guess ahead needs the mod as well. So everybody must have exactly the same mods. `SharedMods` hands them to everybody, asks everybody, and compares before a round begins. For now it takes `.json` mods only; scripts cannot be played together.

Make one as soon as there is a room, on every device:

<!-- given: import type { Room } from 'syndroo/lan'; import type { ModFile, ModKind } from 'syndroo/mods'; declare const room: Room, STARS: ModKind<{}>, picked: ModFile[], start: HTMLButtonElement; declare function ask(names: string, answer: (yes: boolean) => void): void; declare function show(text: string): void; declare function begin(): void; -->
```ts
import { SharedMods, SharedModsError, textIn } from 'syndroo/mods';

const mods = new SharedMods(room, { kind: STARS, alone: ['levels'] });   // the part levels is only for one player

if (room.host) {
  try { mods.set(picked); }                          // the files the host has chosen, [] for none
  catch (e) { if (e instanceof SharedModsError) show(e.message); }
}
mods.on('change', () => {
  if (mods.mine === 'asked') {
    ask(mods.list.map((m) => `${textIn(m.name, 'en')} ${m.version}`).join(', '), (yes) => (yes ? mods.agree() : mods.refuse()));
  }
  for (const s of room.seats) if (mods.of(s.id) === 'no') show(`Player ${s.id} does not want this mod`);
  start.disabled = !room.host || !mods.ready;        // only once everybody has the same
});
start.onclick = begin;
```

| Of `SharedMods` | What it does |
|---|---|
| `set(files)` | Only for the host, and not in the middle of a round. Throws a `SharedModsError` when something is wrong, with the places and reasons in `problems` |
| `list`, `files` | Which mods are picked, to show when asking; the files for `ModFrame`, empty until this player agrees |
| `mine`, `of(id)` | The answer of this player and of a seat: `asked` is none yet, then `yes`, `no`, or `bad` when it cannot be used |
| `agree`, `refuse` | Yes and no. Whoever refuses stays in the room and may still say yes |
| `ready` | Whether everybody who is there has the same. Those who dropped out are not waited for |
| `stamp` | The fingerprint of these mods, the same for the same content |
| `problems` | What is wrong when the own answer is `bad` |

- Whoever comes later is asked as well. Whoever is back after dropping out or loading the page anew is not asked twice about the same mods.
- With `handover` the new host already has the same mods and hands them to whoever comes later.
- When somebody refuses, the host can pick another mod, go on without any with `set([])`, or ask that player to leave with `room.remove(id)`.
- The texts in `list` were written by others, so show them with `textContent`.

### Everybody brings their own

If the host is not to hand them out, give every device its `own`. All must have the same mods. Whoever has others is removed right after coming in, and learns what differs. Nobody is asked, and `set` cannot be used.

<!-- given: import type { Room } from 'syndroo/lan'; import { type ModFile, type ModKind, SharedMods } from 'syndroo/mods'; declare const room: Room, STARS: ModKind<{}>, installed: ModFile[]; declare function show(text: string): void; -->
```ts
const mods = new SharedMods(room, { kind: STARS, own: installed });

const WHY = { missing: 'you do not have it', extra: 'only you have it', version: 'another version', changed: 'another content' };
room.on('ended', () => {
  for (const d of mods.differs) show(`${d.name}: ${WHY[d.why]} ${d.mine ?? ''} ${d.theirs ?? ''}`);
});
```

The content is what counts. Names of files, spaces, the order of keys and the order of installing do not matter.

### Playing together in the frame

The game and its mods are in the frame, and the room stays with the page. The page lends the room to the game with `shareRoom`; the game gets it with `sharedRoom` and hands it to a `Match`.

<!-- given: import type { Room, Rules } from 'syndroo/lan'; import type { SharedMods, ModKind } from 'syndroo/mods'; type Act = { x: number }; type State = { t: number }; declare const room: Room, mods: SharedMods<ModKind<{}>>, STARS: ModKind<{}>, box: HTMLElement, script: string, rules: Rules<State, Act>; -->
```ts
import { Match } from 'syndroo/lan';
import { enter, ModFrame, sharedRoom, shareRoom } from 'syndroo/mods';

// The page: once all are ready, every device opens a frame
function begin(round: number) {
  const frame = new ModFrame(box, { script, mods: mods.files, data: { round } });
  shareRoom(frame, room);                            // ends when the frame is stopped
}

// The game, in the frame
async function play() {
  const door = enter<{ round: number }>()!;
  const [mod] = door.load(STARS);
  const match = new Match<State, Act>(await sharedRoom(door), rules, door.data.round);
}
```

- The game in the frame can only pass on the state of the round and what its player does. It cannot remove anybody, close the room or speak in the chat.
- The room from `sharedRoom` has `me`, `host`, `lead`, `seats`, `round` and `on`; a new host and coming back work as always.
- The extra way takes less than a millisecond there and back.
- Keep rounds with mods out of rankings, and give no rewards for them.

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
