# Saves and random numbers

::demo seed Press the button for another city. Reload the page and the last one is still there

## Saves

```ts
import { keep, kept } from '@syndroo/engine';

keep('my-game.v1', { best: 1200, muted: true });

const old = kept('my-game.v1');
const best = typeof old.best === 'number' ? old.best : 0;
```

- They are in the browser's `localStorage`, so they stay in this browser on this device.
- When nothing was kept, when it is broken or when the browser refuses, `kept` returns an empty object and does not throw.
- Every value you read is `unknown`. Check it first, because a player may come back with a very old save.
- Once your game is out, do not change a key, or its players lose what they had.
- Where the browser refuses to keep anything, it is remembered until the page is closed.

`keepText` and `keptText` keep plain text, for large saves in a format of your own.

## Random numbers with a seed

```ts
import { Rng, hashStr } from '@syndroo/engine';

const rng = new Rng(hashStr('level 3'));
rng.next();                      // 0 to 1, but never 1
rng.int(6);                      // a whole number from 0 to 5
rng.range(10, 20);
rng.pick(['sword', 'bow', 'shield']);
rng.shuffle([1, 2, 3, 4]);       // shuffles the array itself
```

The same seed always gives the same numbers. `hashStr` turns text into a seed: use the date for a daily challenge, or the address of a page to give each page its own level.

`rng.state` is how far it has come. Save it along with your state, and a loaded game goes on in the same order:

<!-- given: import { Rng } from '@syndroo/engine'; const rng = new Rng(1); -->
```ts
const saved = rng.state;
const again = new Rng(0);
again.state = saved;
```

Do not use it for secrets or for prizes. Whoever knows the seed can work out every number.
