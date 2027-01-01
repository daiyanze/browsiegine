# Walls, platforms and shots

Three things that nearly every 2D game needs: walkers stop at walls, jumpers stand on platforms, and shots hit. Each works without the others. This is not a full physics engine: nothing topples, stacks or is thrown about by itself.

A box is `{ x, y, w, h }` from its upper left corner, something round is `{ x, y, r }` from its middle. Your own walls and foes will do as they are, as long as they have these fields. What is `gone` is in nobody's way.

## Seen from above: walls

::demo walls Walk with WASD, the arrows or by pressing somewhere; shots bounce off the walls

<!-- given: declare const input: { x: number; y: number }; -->
```ts
import { moveRound } from 'syndroo';

const walls = [{ x: 100, y: 0, w: 20, h: 200 }, { x: 300, y: 120, r: 30 }];
const me = { x: 40, y: 80 };

// Once a step: where to go in this step, not in a second.
const met = moveRound(me, 12, input.x * 3, input.y * 3, walls);
if (met.length) { /* touches these walls */ }
```

It slides along walls and round posts, and does not get through, however thin the wall and fast the walker. `pushOut(me, 12, walls)` does the second half alone: it moves something out of the walls it is in, after a blast or when a door closes.

## Shots

<!-- given: interface Foe { x: number; y: number; r: number; hp: number } declare const shot: { x: number; y: number; vx: number; vy: number; r: number; seen: Foe[] }, walls: { x: number; y: number; w: number; h: number }[], foes: Foe[]; declare function spark(x: number, y: number): void; -->
```ts
import { allHits, firstHit, touches } from 'syndroo';

const toX = shot.x + shot.vx / 60, toY = shot.y + shot.vy / 60;
const wall = firstHit(shot.x, shot.y, toX, toY, shot.r, walls);
const foe = firstHit(shot.x, shot.y, toX, toY, shot.r, foes, (f) => shot.seen.includes(f));   // these do not count again

if (foe && (!wall || foe.at < wall.at)) foe.what.hp--;
else if (wall) spark(wall.x, wall.y);
```

Only the whole way of a shot tells what it hits: a fast one is in front of a foe in one step and behind it in the next. A hit says `what` it was, how far along the way (`at`, 0 to 1), where the shot was then (`x`, `y`) and which way the surface faces (`nx`, `ny`), for sparks and for bouncing off.

| Function | What it answers |
|---|---|
| `firstHit(x0, y0, x1, y1, r, all, skip)` | What a shot meets first, or `null`. With `r` 0 also whether one can see from here to there |
| `allHits(x0, y0, x1, y1, r, all)` | Everything on the way, the nearest first, for beams |
| `touches(a, b)` | Whether two things overlap, for coins, claws and blasts |

## Seen from the side: platforms

::demo jump A D to walk, Space to jump, S to fall through a ledge; on a phone hold a side, high up to jump

<!-- given: declare const input: { x: number; jump: boolean; down: boolean }; declare let tick: number; declare function thud(speed: number): void; declare function lose(): void; -->
```ts
import { letGo, moveBody, newBody, stepPlatforms } from 'syndroo';
import type { Platform } from 'syndroo';

const all: Platform[] = [
  { x: 0, y: 300, w: 400, h: 60 },                                        // a block, solid from all sides
  { x: 120, y: 220, w: 90 },                                              // no h: a ledge to jump up through
  { x: 400, y: 300, w: 100, y2: 250, h: 110 },                            // a slope
  { x: 520, y: 250, w: 60, path: { dx: 120, dy: 0, secs: 4 } },           // travels there and back
  { x: 720, y: 250, w: 60, sink: { by: 30, speed: 60, back: 30 } },       // sinks under a weight
];
const me = newBody(50, 300, 20, 32);   // (x, y) is between the feet

function step(): void {
  me.vx = input.x * 200;
  if (input.jump && me.air < 0.1) me.vy = -560;   // also just after an edge
  if (input.down) letGo(all, me);                 // falls through the ledge it stands on

  stepPlatforms(all, ++tick / 60, 1 / 60);        // the platforms first, then everybody on them
  const bump = moveBody(all, me, 1 / 60, { gravity: 1500, fall: 800, step: 6 });
  if (bump.landed > 400) thud(bump.landed);
  if (bump.crushed) lose();
}
```

- `moveBody` changes `vx` and `vy` itself: a wall takes the speed towards it, and the ground takes the fall.
- It answers with `side` (-1 or 1 for a wall on the left or right), `head`, `landed` (how fast) and `crushed` (caught between blocks, one of which moves).
- `me.on` is the place in the list of the platform it stands on, so do not reorder or shorten the list. If one breaks, set `gone` on it.
- `step` is how high an edge of a block may be to be walked up and down without a jump. Slopes need no `step`.
- A slope drops from its left or right end to `h` below `y`, so let `h` be more than the difference between `y` and `y2`.
- `firstHit` takes platforms too, slopes included. Ledges do not stop shots.

Bodies do not push each other. Both functions look at all that you give them, which is no trouble for a few hundred; if there are more, give them only what is near. The unit is yours, as long as length, speed and gravity agree on it, and there is no chance in any of it, so it suits [playing together](lan.md) and replays.
