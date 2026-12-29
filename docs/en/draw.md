# Drawing

Flat games are drawn with an ordinary Canvas 2D. The engine only adds what most games need: a camera, effects, pixel figures and words with an edge.

::demo camera A and D walk, space jumps. On a phone, tap to the left or right to jump that way

## Filling the window

<!-- given: declare const canvas: HTMLCanvasElement; -->
```ts
import { fillWindow } from '@syndroo/engine';

const k = fillWindow(canvas);   // canvas pixels for each CSS pixel, 2 at most
canvas.getContext('2d')!.setTransform(k, 0, 0, k, 0, 0);
```

It clears the canvas, so call it at the start and on `resize`, and not when you want to keep what is there.

## Camera

<!-- given: import { Camera } from '@syndroo/engine'; declare const me: { x: number; y: number }, dt: number; declare const canvas: HTMLCanvasElement, g: CanvasRenderingContext2D; -->
```ts
const cam = new Camera(1600, 900);        // how big the world is
cam.scale = canvas.height / 450;          // show 450 units from top to bottom

// for each picture
cam.glide(me.x, me.y, dt);                // follows smoothly, alike at every frame rate
cam.frame(canvas.width / cam.scale, 450); // never past the edge of the world
cam.settle(dt);                           // lets a shake die down
const [jx, jy] = cam.jitter();
g.setTransform(cam.scale, 0, 0, cam.scale, cam.ox + jx, cam.oy + jy);
```

- `cam.shake(8)` shakes by 8 units. Of several at once only the strongest counts, so they never add up.
- `jitter` has no pattern and `off(tick)` has one. Use either.
- The camera does not shake for players who asked their system for reduced motion.
- When all of the world fits, `whole(width, height)` puts it in the middle and nothing has to follow.

## Bits

Dust, sparks, rings and numbers that float up: all that is gone in a moment and means nothing to the rules.

::demo bits Click the picture

<!-- given: declare const x: number, y: number, dt: number; declare const g: CanvasRenderingContext2D; -->
```ts
import { Bits } from '@syndroo/engine';

const bits = new Bits('#131a33');          // the colour of edges
bits.puff(x, y, 10);                       // a little dust
bits.add({ kind: 'word', x, y, vy: -60, t: 0.7, r: 24, word: '+10', color: '#ffd23d' });
bits.act(0.5, (c, k) => {                  // a drawing of its own, k goes from 0 to 1
  c.globalAlpha = 1 - k;
  c.fillRect(x - k * 50, y - 2, k * 100, 4);
});
bits.draw(g, dt);                          // once a frame, with 0 while paused
```

There are `dot`, `ring`, `star`, `line`, `word` and `act`. Each of them takes:

| Field | What it does |
|---|---|
| `t` | How many seconds it lasts |
| `r` | How big it is |
| `vx`, `vy` | How far it flies in a second |
| `fall` | Makes it fall faster and faster |
| `drag` | Makes it slower and slower |
| `turn`, `spin` | How far it is turned and how fast it turns. The built-in kinds ignore them, your own may use them |

Kinds of your own go into the second argument, like `chip` in the example above. There are 260 at once at most, and any more are left out; the third argument changes that. For things in front of and behind the figures, make one `Bits` for each.

## Figures

A small pixel picture, drawn with an edge, that can be squashed and stretched.

<!-- given: declare const g: CanvasRenderingContext2D; -->
```ts
import { Figures } from '@syndroo/engine';

// each picture is 16 by 16 and stands on column 8, row 15
const art = new Figures<'cat' | 'dog'>(16, 16, 8, 15);
await art.load({ cat: ['cat-stand.png', 'cat-run.png'], dog: ['dog.png'] });

art.draw(g, 'cat', 1, '#131a33', { x: 100, y: 200, face: -1, size: 3, tall: 0.9, wide: 1.1 });
art.draw(g, 'dog', 0, '#131a33', { x: 160, y: 200, size: 3 }, '#ffffff');   // all white, for a hit
```

All pictures of one `Figures` have to be the same size. `wide`, `tall`, `lean` and `turn` are measured from the feet, so a squashed figure stays on the ground. A picture with its edge is made once for each colour and kept.

## words

<!-- given: declare const g: CanvasRenderingContext2D; -->
```ts
import { words } from '@syndroo/engine';

words(g, 'Wave one', 320, 80, 40, '#ffffff', '#131a33');   // size 40, white with a dark edge
```

It uses the bold fonts of the system, Chinese included, so there is no font to download.
