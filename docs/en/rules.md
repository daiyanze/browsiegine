# Rules and pictures

Some screens show 60 pictures a second and some 144, and now and then one comes late. If the rules follow the picture, the same jump goes higher on one computer than on another. So keep the two apart: the rules go in fixed steps, and the picture is drawn as often as the screen likes.

## Loop

<!-- given: declare const sim: { step(i: unknown): void }; declare function read(): unknown; declare function draw(between: number, dt: number): void; -->
```ts
import { Loop } from '@syndroo/engine';

const loop = new Loop((dt) => {
  loop.steps(dt, () => { sim.step(read()); });   // rules, 60 steps a second
  draw(loop.between, dt);                         // picture, between the last two steps
});
loop.start();
```

`dt` is the time since the last picture in seconds, 0.1 at most, so a game does not leap ahead when its tab comes back. `new Loop(frame, 30)` makes it 30 steps a second.

| Method | When to use it |
|---|---|
| `start`, `stop` | To begin and to end |
| `steps(dt, step)` | Runs as many steps as are due. Pass `dt / 2` for slow motion, and do not call it while paused |
| `between` | Where the picture is between the last two steps, 0 to 1 |
| `rest` | After a pause, so that the pause does not count |
| `reset` | For a new round, so that nothing is left over from the last one |

A game that needs no fixed steps can use `dt` alone and never call `steps`.

## Drawing between two steps

There are only 8 steps a second below. The pink ball is drawn where the last step left it, the yellow one between the last two.

::demo between Without drawing in between above, and with it below

To do this, remember the old position at the beginning of each step and draw at `old + (new - old) * loop.between`. The price is that the picture is up to one step behind the rules, about 17 milliseconds at 60 steps.

## One convention

The engine does not force this on you, but saves, replays and [playing together](lan.md) get much easier if you keep to it:

- The rules read the input and the state, never the clock, the picture or the size of the window.
- The rules do not use `Math.random` but [an Rng with a seed](save.md).
- The state is plain data that goes straight into `JSON.stringify`.
- How long a key is held is counted by the rules in steps. The input only says whether it is down now.

Then the same seed and the same input always give the same game.

[Effects](draw.md#bits) use `Math.random`, so the rules must not read them.

## Coordinates

| World | x | y | z |
|---|---|---|---|
| Flat games, web pages | right | down | |
| A field at a slant, and the ball | right | towards the camera | up |
| Grid and 3D | right | up | towards the camera |

How big one unit is, is up to the game. Angles are in radians, except for the `fov` of the 3D camera, which is in degrees.
