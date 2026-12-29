# A web page as the map

The engine can turn any web page into a map with things to bump into and to break, and put it back exactly as it was. This is for games in browser extensions and bookmarklets. All positions are positions on the page, so scrolling the page moves the camera.

::demo page Press Start, walk with the arrow keys, click to break things, and press Esc to put them back. On a phone, drag on the left to walk and tap on the right to shoot

The two buttons on the [home page](index.md) are fuller examples. The platformer is in [examples/hop](https://github.com/daiyanze/syndroo/tree/main/examples/hop), and it can also be built as a browser extension that starts on any page.

## Four parts

| Part | What it does |
|---|---|
| `PageMap` | Reads the page and turns elements into blocks; bumping, line of sight, open spots |
| `PageFx` | Everything that is done to the page, and undoing it |
| `Input` | Keyboard, mouse and touch, kept from the page while the game runs |
| `Walls` | Gives elements walls with depth in a game seen at a slant. Others do not need it |

`PageMap` and `PageFx` both take a name, and it has to be the same. Elements you add to the page carry `data-<name>`, which keeps them off the map.

## PageMap

It only reads the page and never changes it. Pages can be large, so it reads for just a moment in each frame.

<!-- given: import { PageMap } from '@syndroo/engine'; declare const dt: number; let look = 0; const me = { x: 0, y: 0 }; const map = new PageMap({ hp: () => 1, wall: () => 0, dress: (b) => b }, 'x'); -->
```ts
map.observe();       // watches the page for changes
map.startScan();

// for each frame
if (map.scanning) map.scanStep(4);          // 4 milliseconds at most
if ((look -= dt) <= 0) {
  look = 0.4;                               // now and then, keeps up with the page
  map.refreshVisible(scrollX, scrollY, scrollX + innerWidth, scrollY + innerHeight);
  map.maybeRescan(performance.now());
}
const touched = map.resolve(me, 12);        // pushes a circle of radius 12 out, and returns the block it touched
```

Each block has its place (`x`, `y`, `w`, `h`), its element `el`, and a `role` that says what it is:

| `role` | What it is |
|---|---|
| `picture` | Images, videos, canvases, icons, frames |
| `button` | Buttons, checkboxes, menus |
| `field` | Something to type into |
| `heading` | Headings |
| `link` | Links in text |
| `panel` | Boxes with a border, a shadow or a background |
| `ad` | Advertisements |

The engine says what it is, and you decide what that means in your game. That is the first argument of the constructor:

```ts
import { PageMap } from '@syndroo/engine';
import type { PageBlock } from '@syndroo/engine';

interface Thing extends PageBlock { loot: number }

const map = new PageMap<Thing>({
  hp: (role, w, h) => (role === 'picture' ? 20 : 5),        // how much it takes
  wall: () => 0,                                             // how high its wall is, for views at a slant
  dress: (b) => {
    if (b.role === 'heading') b.solid = true;                // whether it can be hit
    return Object.assign(b, { loot: b.w * b.h > 40000 ? 3 : 1 });   // fields of your own
  },
}, 'my-game');
```

You will also want `query` (the blocks in an area), `visibleAt` (what is at a place), `segClear` (whether nothing is between two points) and `findFree` (an open spot nearby). The [API](api.md#PageMap) page has them all.

## PageFx

<!-- given: import { PageFx } from '@syndroo/engine'; declare const map: import('@syndroo/engine').PageMap, block: import('@syndroo/engine').PageBlock; -->
```ts
const fx = new PageFx('my-game');
fx.init();

fx.hit(block, 1, 0);           // a quick shake
map.kill(block);               // off the map
fx.destroy(block);             // and off the page
const word = fx.knockWord(200, 150);   // knocks out the word at that point of the window and tells how it looked, so you can let it fly

fx.restore();                  // puts everything back
```

- `kill` is for the map and `destroy` for the page, so call both.
- `mark` remembers this moment and `rollback` returns to it, for starting a level again. Bring its blocks back with `map.revive`.
- Always call `restore` when the game ends. The page is somebody else's.

## Input

While the game runs, the keyboard, the mouse and the wheel belong to it, and the page gets nothing.

<!-- given: import { Input } from '@syndroo/engine'; -->
```ts
const input = new Input();
input.attach();

// for each frame
const side = +input.down('KeyD', 'ArrowRight') - +input.down('KeyA', 'ArrowLeft');
if (input.hit('Space')) { /* it has just been pressed */ }
if (input.clicked) { /* at input.mouseX, input.mouseY in the window */ }
input.endFrame();              // at the end of every frame

input.detach();                // gives it all back to the page
```

For a phone, tell the constructor where the stick is: `new Input({ steers: (x) => x < innerWidth / 2, wake: () => sound.wake() })`. Then `input.push()` is where the stick is pushed, and a tap anywhere else is a `clicked`.

## What it cannot do

- It only knows pages that scroll as a whole. Inside a box that scrolls by itself, positions will be off.
- Bars that float on the screen are not part of the map.
- It cannot look into frames from other sites. Such a frame is one block.
- A `panel` has other blocks inside, and breaking it hides them too. That is why panels and links cannot be broken unless you say so.
- Some sites forbid foreign scripts. A bookmarklet does not start there, but an extension does.
