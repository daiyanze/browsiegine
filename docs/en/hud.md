# Notices and arrows

“Wave three” has to show for some seconds and then go away, and when the goal is out of sight an arrow has to point to it. The engine works out when and where; what it looks like is yours.

::demo hud Follow the arrow to the stars: walk with WASD or the arrow keys, or hold a finger where you want to go. Keep walking into the end of the world, and its notice never covers the one about a star

## Notice

Shows one thing at a time, which goes away by itself.

```html
<div id="note" role="status"></div>
```

<!-- given: declare const dt: number, paused: boolean; -->
```ts
import { Notice } from 'syndroo';

const note = document.getElementById('note')!;
const notice = new Notice((text) => {          // another one, or null for none
  note.hidden = text === null;
  if (text !== null) note.textContent = text;
});

notice.say('Not enough wood');                 // for 2.5 seconds
notice.say('Here comes the boss', 4, 1);       // for 4 seconds, with rank 1
notice.say('Not enough wood');                 // left out, the boss is still there
notice.after('Keep away from the red', 3);     // once all before it are gone

// for each picture
if (!paused) notice.step(dt);                  // without it, while paused, the notice waits too
```

| Name | What it does |
|---|---|
| `say(what, secs, rank)` | Shows it at once instead of what is there. If that has a higher `rank`, it is left out and the answer is false |
| `after(what, secs, rank)` | Waits its turn and is never left out. Shows at once if there is nothing else |
| `step(dt)` | Once for each picture |
| `clear()` | Takes everything away, also what waits. For a new round |
| `now` | What is shown, or `null` |
| `left` | How many seconds it still stays, or 0 |

- `rank` is 0 unless you say otherwise. Between equals, the later one wins.
- With `Infinity` for `secs` it stays until something else comes or you call `clear`.
- It need not be a text. A title, a line below and a colour can go together: `new Notice<{ big: string; small: string; tone: string }>(…)`.
- With `role="status"`, screen readers read it out.
- On a canvas, leave out the function and read `now` for each picture. To let it fade at the end: `g.globalAlpha = Math.min(1, notice.left * 2)`.
- It is not for lists that show several at once, such as who beat whom.

## atEdge

Gives `null` while the target is in sight, and otherwise where to draw the arrow and which way it points.

<!-- given: import { Camera } from 'syndroo'; declare const cam: Camera, g: CanvasRenderingContext2D, k: number; declare const goal: { x: number; y: number }; -->
```ts
import { atEdge } from 'syndroo';

// k is what fillWindow returned. First, where the target is on the screen
const x = (goal.x * cam.scale + cam.ox) / k, y = (goal.y * cam.scale + cam.oy) / k;
// where arrows may be: 40 from the rim, and 120 more at the bottom for the buttons of a phone
const edge = atEdge(x, y, { x: 40, y: 40, w: innerWidth - 80, h: innerHeight - 200 });
if (edge) {
  g.setTransform(k, 0, 0, k, edge.x * k, edge.y * k);
  g.rotate(edge.turn);                         // 0 points to the right
  g.beginPath(); g.moveTo(18, 0); g.lineTo(-10, -14); g.lineTo(-10, 14); g.fill();
}
```

- The target and the area may be in units of the screen or of the world, as long as both are in the same.
- The arrow lies on the line from the middle of the area to the target. When the player is not in the middle, for example at the end of the world, give the player's place as the fourth argument, and it points from there.
- It appears right where the target leaves the area, without a leap. So there is an arrow too when buttons cover the target.
- For several targets, call it once for each. Arrows that lie on top of each other are not moved apart.

In 3D, use `stage.toward` instead of `stage.spot`. For a target behind the camera `spot` gives `null`, while `toward` tells you on which side it is:

<!-- given: import type { Stage } from 'syndroo/solid'; declare const stage: Stage, goal: { x: number; y: number; z: number }; -->
```ts
import { atEdge } from 'syndroo';

const [x, y] = stage.toward(goal.x, goal.y, goal.z);
const edge = atEdge(x, y, { x: 40, y: 40, w: innerWidth - 80, h: innerHeight - 80 });
```
