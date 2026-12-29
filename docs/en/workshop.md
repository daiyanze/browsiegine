# AI workshop

Lets players use an AI of their own to make levels, weapons, things or stories for your game. They enter an address and a key, get the list of models there and choose one. The AI only writes data, never code.

::demo workshop The AI in here is made up, stays offline and gets it wrong at first on purpose. See how the engine hands back what is wrong until it is right

It is imported on its own from `browsiegine/workshop`, so a game without it does not carry it. It is for playing alone: nobody else has what was made, so do not let a game that uses it be played together. In a game with [playing together](https://github.com/daiyanze/browsiegine#readme), give the reason as `solo` to `Room.open` and `Room.join`, and there will be no room. If it is first used during a game, call `room.leave()` before.

## Saying what you want

A `Kind` describes one kind of work: what the AI has to know, the fields, a good example, and a check of your own.

```ts
import { group, num, text, type Kind, type Of } from 'browsiegine/workshop';

const fields = group({
  name: text('its name', 24),
  damage: num('damage', 5, 40),
  wait: num('seconds between two hits', 0.2, 2),
});
type Weapon = Of<typeof fields>;

const WEAPON: Kind<Weapon> = {
  about: 'What the game is, and what makes a weapon fun...',
  fields,
  sample: { name: 'Boomerang slipper', damage: 12, wait: 0.8 },
  check: (w) => (w.damage / w.wait > 60 ? ['damage / wait is over 60, that is too strong'] : []),
};
```

| Field | What it is |
|---|---|
| `text` | Text, with the most letters it may have |
| `num` | A number in a range, whole if you like |
| `pick` | One of a few, such as the moves your game has |
| `color` | A colour such as `#1f62c9` |
| `rows` | A map drawn with letters. A row that is slightly short is filled up |
| `list`, `group` | Many of the same, or several things together |

Whatever you did not ask for is dropped. `check` sees what fields cannot, such as a map without a way through, which [`Grid`](grid.md) can find out. Write one sentence for each fault. The AI reads them.

## Reaching the player's AI

<!-- given: const typed = { url: '', key: '' }; declare function ask_player<T>(from: T[]): Promise<T>; -->
```ts
import { connect, findModels } from 'browsiegine/workshop';

const { url, models } = await findModels(typed);         // { url, key } from the player
const model = await ask_player(models);                  // their choice, not yours
const ask = connect({ url, key: typed.key }, model);
```

- `findModels` is also the way to check the address and the key. It completes the address, so use the `url` it gives back.
- Claude is spoken to in its own format, every other address in the OpenAI-compatible one, including Ollama on the player's computer. `PLACES` has a few common addresses.
- `writes: false` is a guess from the name that a model does not write text.
- `choose` and `choice` remember the last address and model. The key is kept only if the player agrees.
- An `Ask` is just a function: questions in, text out. You may bring your own, as the example above does.

## Making one and keeping it

<!-- given: import { group, text, type Ask } from 'browsiegine/workshop'; declare const ask: Ask; const WEAPON = { about: '', fields: group({ name: text('', 9) }), sample: { name: '' } }; -->
```ts
import { Shelf, make } from 'browsiegine/workshop';

const shelf = new Shelf('my-game.weapons', WEAPON);      // what was made, kept in the browser
const wish = 'a slipper that flies back';
const { made } = await make(ask, WEAPON, {
  wish,
  language: 'English',
  onProgress: (p) => console.log(p.at, p.go),            // writing, or what is wrong
});
shelf.add(wish, made);
```

If it fails a check, the faults go back to the AI, three tries at most, and the player pays for each. `from` changes an earlier one, and `signal` stops it halfway. Put anything that comes from a file through `look` first.

## When it goes wrong

<!-- given: declare const work: Promise<unknown>; declare function say(text: string): void; -->
```ts
import { LinkError, MakeError } from 'browsiegine/workshop';

try { await work; } catch (e) {
  if (e instanceof MakeError) say('Three tries and still not right. Try other words.');
  else if (e instanceof LinkError && e.trouble === 'key') say('That key was refused.');
  else if (e instanceof LinkError && e.trouble === 'unreachable') say('No answer, or this address does not let web pages in.');
  else throw e;
}
```

The others are listed at [`Trouble`](api.md#Trouble). Some addresses do not let web pages in. A browser cannot tell that from being offline, so both are `unreachable`. Ollama needs `OLLAMA_ORIGINS` set to the address of your game, and Chrome asks once whether the page may reach this computer.

## Looking after the key

- The key goes from the page straight to the address the player entered and nowhere else. It never shows up in errors or in what is kept.
- Only `https` is accepted, except on the player's own computer and home network, and redirects are not followed.
- Any script on the same site can read a key kept in the browser. Have no scripts you do not trust on the site of your game.
- Suggest a separate key with a spending limit.
- Show what the AI wrote as text. Never insert it as markup.

A complete example, in which an AI makes a level, is in [examples/level](https://github.com/daiyanze/browsiegine/tree/main/examples/level).
