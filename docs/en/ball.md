# A field and a ball

These two are often used together, but each works without the other: `GroundView` draws flat ground with depth on an ordinary 2D canvas, and `stepBall` lets a ball fly, bounce and roll.

::demo ball Click the ground to shoot from there. The white dots are the path worked out ahead

## GroundView

x runs to the right, y towards the camera and z up.

<!-- given: declare const canvas: HTMLCanvasElement, g: CanvasRenderingContext2D, players: { x: number; y: number }[]; declare function drawPlayer(x: number, y: number, k: number): void; -->
```ts
import { GroundView } from '@syndroo/engine';

const view = new GroundView();
view.size(canvas.width, canvas.height);
view.look({ x: 0, y: 14, z: 8, tilt: 0.45, fov: 0.6 });   // where it is, how far it looks down, how much it sees

for (const p of players.sort(GroundView.order)) {          // the far ones first
  const s = view.at(p.x, p.y);
  drawPlayer(s.x, s.y, s.k);                                // k is how many pixels one unit is there
}
const spot = view.back(200, 300);                           // the ground under a point of the screen, null for the sky
```

`flat(s)` tells how flat a circle on the ground looks at that spot, for shadows and rings under feet. Behind the camera `k` is 0, so draw nothing there.

## The ball

Its state is plain data and nothing about it is random, so the same ball always takes the same path.

```ts
import { newBall, stepBall } from '@syndroo/engine';
import type { BallRules, Solid } from '@syndroo/engine';

const RULES: BallRules = {
  r: 0.11, gravity: 9.8,
  bounce: 0.6, grip: 0.8,   // the share of its speed it keeps when it lands, upwards and along the ground
  roll: 1.2,                // what rolling costs it every second
  air: 0.01,                // drag
  curl: 0.25, calm: 0.4,    // how much spin bends its way, and how much spin is lost every second
};
const post: Solid = { id: 'post', kind: 'bar', ax: 3, ay: 0, az: 0, bx: 3, by: 0, bz: 2.4, r: 0.06, bounce: 0.5 };

const ball = newBall(0, 0, 1);
ball.vx = 12;
for (const hit of stepBall(ball, RULES, [post], 1 / 60)) {
  if (hit.id === 'post' && hit.speed > 3) { /* clang! */ }
}
```

It can hit three kinds of things: a `bar` (a round pole such as a goal post), a `box` (such as a backboard, or a net if its `bounce` is small) and a `ring` that it can fall through. The ground has the id `ground`. However fast it is, it does not pass through a thin post.

| Function | What it answers |
|---|---|
| `toss(from, to, seconds, rules)` | How to throw it so that it is there after that time |
| `rollFor(far, arrive, rules)` | How fast to roll it so that it arrives with that speed |
| `rollTime(far, speed, rules)` | How long it rolls to get there, or `Infinity` if it never does |
| `foresee(ball, rules, solids, dt, count, every)` | Where it will be, for computer players and guide lines |

The unit is yours, but length, speed and gravity have to agree on it. While `ball.held` is not -1, somebody has the ball and `stepBall` leaves it alone.
