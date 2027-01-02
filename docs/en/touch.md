# Everything that fingers do

Tap, tap twice, hold, swipe, drag, pinch: all that people are used to on a phone is here, and each of them can also be done with a keyboard, a mouse and a gamepad. The game never has to ask what the player uses.

::demo touch Choose one above: taps, a map, cards, pages up and down, a long list. On a phone, a computer or with a gamepad

## Which one to use

| For | Use | Fingers | Mouse and touchpad | Keyboard | Gamepad |
|---|---|---|---|---|---|
| Actions of a game | [`Controls`](#as-actions) | Tap, tap twice, hold, swipe four ways | The mouse buttons you name | The keys you name | The buttons you name |
| Page by page | [`Pager`](pager.md) | Swipe to the side, or [up and down](pager.md#up-and-down) | Wheel | Page Up, Page Down, arrows | L1, R1, cross |
| A long list | [`list` of a `Pager`](pager.md#a-long-list) | Scroll freely, pull down to reload | Wheel | Page Up, Page Down, arrows, R to reload | L1, R1, cross, the left button to reload |
| A map, a board, a picture | [`Zoom`](#zooming-and-moving) | Drag, throw, pinch, turn, tap twice | Drag, wheel, double click | + and −, brackets to turn | L2, R2, right stick, L1 and R1 to turn |
| Playing cards, sorting a bag | [`Drag`](#dragging-things) | Drag it, or tap it and then the place | The same | Enter on it, then Enter on the place | The same, with the button that confirms |
| Anything else | [`Gestures`](#gestures-of-your-own) | All of it | All of it | Up to you | Up to you |

A touch is only ever one of these. After dragging, holding or pinching, letting go never presses the button underneath.

Swiping in from the edge of the screen is left out. iPhones and Android use that themselves to go back, and a page cannot stop them.

## As actions

Give an action of [`Controls`](controls.md) a `touch`, and say with `swipe` over which element:

<!-- given: import { Controls } from 'syndroo'; declare const board: HTMLElement; -->
```ts
const controls = new Controls({
  hit: { keys: ['Space'], pad: ['south'], touch: 'tap' },      // one tap
  dash: { keys: ['KeyX'], pad: ['west'], touch: 'double' },    // two quick ones
  charge: { keys: ['KeyC'], pad: ['r1'], touch: 'hold' },      // a finger that lies still
  jump: { keys: ['ArrowUp'], pad: ['north'], swipe: 'up' },    // a swipe
}, { on: () => true, swipe: board, names: { tap: 'Tap', double: 'Tap twice', hold: 'Hold' } });
```

- They are read like keys: `controls.hit('hit')`. An action that is held stays `down` until the finger is up, for charging a shot.
- Where an action has `double`, a single tap only counts after 0.3 seconds, as a second one might come. Where taps must be quick, do without `double`.
- `names` are the words for hints on a touch screen. Without them there is no hint.

## Zooming and moving

Put a box on the page. Its first child is what one looks at:

<!-- given: import type { Controls } from 'syndroo'; declare const controls: Controls<any>; declare function choose(x: number, y: number): void; -->
```ts
import { Zoom } from 'syndroo';

const zoom = new Zoom(document.querySelector<HTMLElement>('#map')!, {
  max: 5,                          // five times as large at most, 4 if left out
  controls,                        // where keyboard and gamepad come from
  tap: (x, y) => choose(x, y),     // the place on the map, already worked out
});

zoom.look(120, 80, 2);   // shows a place at once, twice as large
zoom.zoom(1);            // glides back to the first size
```

A map that is larger than the box cannot be dragged off its edge, and a smaller one lies in the middle. Thrown, it goes on for a while.

| Option | What it does |
|---|---|
| `min`, `max` | The smallest and the largest scale, 1 and 4 if left out |
| `near` | The scale after a double tap, 2.5 if left out. With 0 there is none, and `tap` need not wait |
| `turn` | Two fingers also turn it |
| `hold(x, y)` | A finger that is held, or the right mouse button, with the place on the map |
| `move` | A way from elsewhere, such as `() => controls.move`, so that the arrows move the map too |
| `draw`, `size` | Draw it yourself, such as on a canvas, and how large it is at scale 1 |
| `on`, `still` | Whether it may move now; whether the player wants less motion |

On a canvas, a place on the map is at `zoom.x + place * zoom.scale`, as long as it is not turned. `zoom.place(x, y)` is the other way round.

## Dragging things

```html
<div id="table">
  <div class="slot"><button class="card">A</button><button class="here">Put here</button></div>
  <div class="slot"><button class="here">Put here</button></div>
</div>
```

```ts
import { Drag } from 'syndroo';

new Drag(document.querySelector<HTMLElement>('#table')!, {
  items: '.card',
  into: '.slot',
  can: (card, slot) => slot.children.length < 5,    // whether it may go there, can be left out
  drop: (card, slot) => { slot.prepend(card); },    // you put it there
});
```

- What misses or may not go there slides back by itself.
- What is held has `data-held`, and the place it would go to `data-over`. Show both with CSS.
- Nobody has to drag: press one to take it and a place to put it down. Escape or a second press puts it back. That is how it works with keys and a gamepad, so have buttons both for the cards and in the places.
- If the box itself scrolls, write `scroll: 'y'`. A finger then has to rest on a card before it can be taken.
- The box and what is around it must not have `overflow: hidden`, or a card is cut off at the edge.

## Gestures of your own

Where none of these fit, `Gestures` tells what the fingers do. All places are in pixels from the corner of the element.

<!-- given: declare const canvas: HTMLCanvasElement; declare const world: { x: number; y: number; scale: number }; declare function menuAt(x: number, y: number): void; -->
```ts
import { Gestures } from 'syndroo';

const hand = new Gestures(canvas, {
  hold: (x, y) => menuAt(x, y),          // held, or the right mouse button
  move: (g) => {                         // one finger or more
    world.x += g.dx;
    world.y += g.dy;
    world.scale *= g.scale;              // two fingers, or the wheel
  },
});
```

Write only those you need of `tap`, `double`, `hold`, `move` and `end`. `move` also gets `turn`, in radians, `fingers`, how many there are, and the middle between them. `end` gets the speed.

Tested in Chrome with simulated touches, a real mouse and real keys, and a simulated gamepad. Real phones, gamepads and touchpads have not been tried yet.
