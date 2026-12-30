# 3D worlds

The 3D part is imported by itself, so a flat game does not carry it:

```ts
import { Blocks, Shapes, Stage } from '@syndroo/engine/solid';
```

::demo solid The button at the lower left switches between a raised view and a pair of eyes

Underneath is three.js 0.188, and nothing of it shows in the API. So you need not learn it, and it can be replaced one day. The price is that you cannot reach its objects, and there are no shaders or model files. It suits worlds made of boxes, pixel pictures and standing cards.

x goes right, z towards the camera and y up, the same as in [Grid](grid.md), so a map of cells can be drawn in 3D as it is.

## Stage

The scene, its light, its haze and its camera. A game has one.

```ts
import { Stage } from '@syndroo/engine/solid';

const canvas = document.querySelector('canvas')!;
let stage: Stage;
try {
  stage = new Stage(canvas);
} catch (e) {
  document.body.textContent = 'This browser cannot show 3D.';   // there is no WebGL
  throw e;
}
stage.resize(innerWidth, innerHeight);
stage.light({ sky: '#dfe7ff', ground: '#4c5f9e', soft: 1.6, sun: '#fff', hard: 2.4, from: [-8, 16, 6], over: [0, 0], reach: 20 });
stage.air('#8fa3d9', ['#8fa3d9', 20, 60]);   // the sky, and haze from 20 to 60

// for each picture, one of the two cameras (haze is for the second)
stage.lookDown({ x: 0, z: 0, tall: 10 });                          // from above at a slant, without perspective
stage.look({ x: 0, y: 1.6, z: 5, yaw: 0, pitch: 0, fov: 70 });     // somebody's eyes
stage.render();
```

- A `yaw` of 0 looks along -z, up the map, and more turns right. More `pitch` looks up.
- The raised camera is 60 units away from what it looks at, so haze would cover everything. With `lookDown`, leave the haze out or let it begin beyond 60.
- `under(px, py)` finds the ground under a point of the screen, for `lookDown` only. `spot(x, y, z)` goes the other way, for names and health bars.
- Call `ease(milliseconds)` for every picture, and it is drawn less sharp when it gets slow.
- `cost` tells how many calls and triangles the last picture took.
- Names, crosshairs and scores go on a 2D canvas on top.

## WebGL or WebGPU

There are both, and you choose. `new Stage(canvas)` draws with WebGL and `await openWebGPU(canvas)` with WebGPU. Either gives you a `Stage`, and everything after that is written the same:

```ts
import { Stage } from '@syndroo/engine/solid';
import { openWebGPU } from '@syndroo/engine/solid/webgpu';

const canvas = document.querySelector('canvas')!;
// WebGPU, or WebGL where the browser has none
const stage = await openWebGPU(canvas).catch(() => new Stage(canvas));
console.log(stage.api);   // 'webgpu' or 'webgl'
```

::demo gpu The buttons at the lower left draw the same picture anew with the other one

| | WebGL | WebGPU |
|---|---|---|
| How to make it | `new Stage(canvas)`, ready at once | `await openWebGPU(canvas)`, takes a moment |
| Browsers | Nearly all | Newer ones only, and the page must be on https or localhost |
| Size of the game | Smaller | Carries the WebGPU part of three.js as well, about 180 kB compressed |
| Where it is missing | Throws, and all you can do is tell the player | Throws, and the same canvas still takes WebGL |

- When in doubt, take WebGL. WebGPU is not always faster: where shadows or too many pixels make a picture slow, there is just as much to draw with either. Compare them on the devices you care about.
- Both look the same, but for single pixels at the rims of things and of shadows.
- A canvas that was drawn on with one can not change to the other. To let players switch, load the page anew or take a new canvas.
- The code for WebGPU is only packed into your game when you import `@syndroo/engine/solid/webgpu`.

## Putting things in

| Part | What it is for | How |
|---|---|---|
| `Shapes` | Boxes and faces that stand still, such as the whole map, or one thing that moves as a whole | Add them, then `weld` them into one |
| `Blocks` | A crowd of plain boxes or balls that move: bits, tracers, smoke. After `frame` they belong to one thing that turns and tilts as a whole, such as a car | Put anew for every picture |
| `Copies` | A crowd of one built thing: trees, wheels, ships | Add boxes and faces and `weld` them once, then put anew for every picture |
| `Balls` | Smooth balls that roll, each wrapped in a picture: numbers, stripes, patches | Pictures at the start, then `at` and `roll` for every picture |
| `Cards` | A crowd of flat pictures: people who stand, rings on the ground, marks that face the camera | Put anew for every picture |
| `Reliefs` | Pixel pictures grown thick, such as weapons | Put anew, and `hold` shows one in the player's hands |
| `Sheet` | One large picture on the ground, which `drape` lays over hills | `changed` after you paint on its canvas |
| `Sea` | Water out to the horizon, and a sky with clouds. WebGL only | `flow` for every picture |
| `Atlas` | Many small pictures on a large one, for `Shapes` and `Cards` | Filled at the start |

To put things anew, call `begin`, then `put` for each, then `end`:

<!-- given: import { Atlas, Cards } from '@syndroo/engine/solid'; declare const stage: import('@syndroo/engine/solid').Stage, people: { x: number; z: number; hurt: boolean }[], picture: HTMLCanvasElement; -->
```ts
const atlas = new Atlas(1024, 1024, true, 8);        // true for pixel art, 8 is the gap between pictures
const spot = atlas.add(picture);
const crowd = new Cards(stage, atlas, 64, 'stand');  // up to 64 that stand

// for each picture
crowd.begin();
for (const p of people) crowd.put({ x: p.x, y: 0, z: p.z, w: 1, h: 1.6, spot, flash: p.hurt ? 1 : 0 });
crowd.end();
```

Balls that roll go like this. The picture is twice as wide as it is high and wraps around once. `roll` takes the spin around the same three axes, x, y and z:

<!-- given: import { Balls } from '@syndroo/engine/solid'; declare const stage: import('@syndroo/engine/solid').Stage, skin: HTMLCanvasElement, dt: number; let x = 0; -->
```ts
const balls = new Balls(stage, 0.5, [skin]);   // a radius of 0.5, one ball for each picture

// for each picture: rolling to the right at 2 units a second
x += 2 * dt;
balls.at(0, x, 0.5, 0);
balls.roll(0, 0, 0, -2 / 0.5, dt);
```

A `Shapes` that moves as a whole, such as a cue or a barrel, is moved with `at` and pointed with `aim`. Build it so that it lies towards -z.

## Wide worlds

The eyes see 200 units far unless told otherwise. For a sea or a wide land, say how far, and take the shadows along:

<!-- given: import { Copies, Sea } from '@syndroo/engine/solid'; declare const stage: import('@syndroo/engine/solid').Stage, boat: { x: number; z: number; yaw: number }, trees: { x: number; y: number; z: number }[], dt: number; -->
```ts
stage.reach(1, 3000);                      // from 1 to 3000 units
const sea = new Sea(stage, { deep: '#0a4a8c', shallow: '#2f9fd0', mirror: '#9cc8f0', high: '#2f7fe0', low: '#cfe8fb', sun: [-0.5, 0.6, 0.4], haze: [400, 2400] });

const tree = new Copies(stage, null, 500); // up to 500, plain colours without an atlas
const wood = '#7a5230', leaf = '#2f8f4e';
tree.box(-0.2, 0, -0.2, 0.4, 2, 0.4, wood, wood, wood, wood, null);
tree.box(-1, 2, -1, 2, 2.4, 2, leaf, leaf, leaf, leaf, leaf);
tree.weld();

// for each picture
stage.look({ x: boat.x, y: 3, z: boat.z, yaw: boat.yaw, pitch: 0, fov: 60 });
stage.follow(boat.x, boat.z);              // the area with shadows goes along
sea.flow(dt);                              // after the camera has been placed
tree.begin();
for (const t of trees) tree.put(t.x, t.y, t.z);
tree.end();
stage.render();
```

From a high camera that moves fast, small waves and glints seem to flicker. `sea.calm(1)` leaves only the large, slow waves; `sea.calm(0)` brings the rest back, and values in between work too.

The water is at a height of 0 and only a picture of waves, so what floats has to rock by itself.

## Keeping it fast

- All of one kind are drawn at once, however many there are. So make one `Cards` for everybody and not one for each.
- Only `Shapes` and `Copies` throw shadows. Those of `Shapes` are worked out only when they change. With `Copies` it is off unless you ask for it, and then it happens for every picture. Make a separate one with `shade` off for what moves, or the shadows are worked out for every picture.
- Put your pictures on the same `Atlas` where you can.
- Call `stage.warm()` once when everything is on the stage and the player still waits. It draws all of it once, hidden things too, so that nothing stutters when it first shows in the middle of the game.
- When a level ends, call `dispose` on what you no longer need.
