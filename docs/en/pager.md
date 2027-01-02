# Pages that turn as in an app

Levels, heroes, a shop: what does not fit on one screen goes on several pages. A `Pager` turns them. The page follows the finger, and when it is let go its speed decides whether it goes on or comes back; at either end it only gives a little. The same pages also turn with a mouse wheel, a keyboard and a gamepad, and the game never has to ask what the player uses.

::demo pager Swipe, roll the wheel, use the arrows, Page Up and Page Down, or a gamepad. A swipe never chooses a level by mistake

## Pager

Put a box on the page. Each of its children is a page:

```html
<div id="worlds">
  <div>The buttons of the first page</div>
  <div>The buttons of the second page</div>
</div>
```

<!-- given: import type { Shell } from 'syndroo'; declare const shell: Shell<any, any>; declare function dots(page: number): void; -->
```ts
import { Pager } from 'syndroo';

const pager = new Pager(document.querySelector<HTMLElement>('#worlds')!, {
  controls: shell.controls,            // where keyboard and gamepad come from
  turn: (page) => dots(page),          // another page, for example to mark its dot
});

pager.turn(1);     // one page on, or false at the end
pager.go(3);       // slides to the fourth page; pager.go(3, true) is there at once
```

| The player uses | How pages turn |
|---|---|
| A finger | Swiping left and right, with the page under the finger. A quick throw turns it, and so does letting go beyond the middle |
| A mouse or touchpad | The wheel, and sideways on a touchpad |
| A keyboard | Page Up and Page Down. On the screens of a [`Shell`](shell.md) also the arrows, at the edge of a page |
| A gamepad | L1 and R1, and the cross or the stick at the edge of a page |

- **A swipe is never a press.** Once a finger has gone 10 pixels it does not tap any more, whatever button it is let go on. Write `onclick` as always; there is nothing to tell apart.
- A finger that comes down while the pages still move catches them, and that is no tap either.
- The box needs a height, and each page is as large as the box. The page around it still scrolls up and down.
- Buttons on pages that are out of sight cannot be reached, by the focus or by a screen reader.
- Where the system asks for less motion, the page is there as soon as it is let go. If your game has a setting of its own for that, say so with `still`.
- Call `show()` after pages have come or gone.

| Name | What it does |
|---|---|
| `page` | The page, from 0. While they move, the one they go to |
| `at` | Where the picture is; 1.5 is half way from the second to the third |
| `pages`, `moving` | How many there are, and whether they still move |
| `turn(by)`, `go(page, now)` | So many pages on, or to one of them |
| `show()`, `close()` | The number of pages has changed; no longer needed |

| Option | What it does |
|---|---|
| `turn(page, hand)` | Another page. `hand` is true when the player did it, for a sound |
| `on` | Whether they may turn now. What is hidden never turns |
| `start` | The page to begin with |
| `gap` | Pixels between two pages |
| `keys`, `pad` | Other keys and gamepad buttons, two each, back first |
| `way` | `'y'` for up and down, see below |
| `list`, `more`, `fresh`, `pull` | A long list, see below |
| `wheel` | The element over which the wheel counts too, such as the whole screen, or `false` for no wheel |

For hints, write `<kbd data-act="pageBack"></kbd>` and `<kbd data-act="pageOn"></kbd>`. They follow the device like those of [any other action](controls.md#hints-for-the-buttons). Without a `Controls`, leave `controls` out: then only Page Up and Page Down work, and a gamepad has to call `turn`.

### Up and down

With `way: 'y'` the pages lie one below the other, and one swipes from screen to screen as in an app for short films. All the rest is as above; the arrows and the cross then go on at the upper and lower edge.

<!-- given: import { Pager } from 'syndroo'; declare const box: HTMLElement; -->
```ts
new Pager(box, { way: 'y' });
```

Such a page must not scroll up and down itself, as the same finger cannot mean both. Pages to the side may hold pages up and down, and the other way round.

### A long list

With `list: true` the box is one long list that stops wherever one lets it, not at pages. The browser does the scrolling, so it is as smooth as any other list on the phone.

<!-- given: import { Pager, type Controls } from 'syndroo'; declare const box: HTMLElement; declare const controls: Controls<any>; declare function load(from: number): Promise<HTMLElement[]>; -->
```ts
new Pager(box, {
  list: true,
  controls,
  more: async () => {                          // the end comes near, so get some more
    const rows = await load(box.children.length);
    box.append(...rows);
    return rows.length > 0;                    // false when that was all
  },
  fresh: async () => {                         // pulled down at the top and let go
    box.replaceChildren(...await load(0));
  },
});
```

- The list follows the finger and, once thrown, goes on and slows down by itself; a touch stops it. That is the browser's own doing. Where an app shows the page without it, or it breaks off because the list grew, the engine goes on instead. It slows down as an iPhone does and bounces at the end.
- Page Up, Page Down, L1 and R1 go on by a screen and keep a little of the one before. The arrows and the cross bring along the row they lead to.
- `page` and `pages` count screens, and `turn` runs when another one is reached.
- `more` is not asked again before it is done. If the list is still too short then, it is.
- `pull(by)` tells how far it is pulled: 1 when letting go reloads it, and while it does. The whole box moves down, so a line behind it comes into sight. R on a keyboard and the left button of a gamepad reload too, as the action `pageFresh`.
- For a list that goes to the side add `way: 'x'`. It cannot be pulled.
- `more` and `fresh` can be left out. Call `show()` after you have changed the list yourself.

### Drawing the pages yourself

For pages on a canvas, or in an unusual order, `of` says how many there are and `draw` shows them. It runs for every picture while they move, and last with a whole number:

<!-- given: import { Pager } from 'syndroo'; declare const canvas: HTMLCanvasElement; declare function drawWorld(n: number, x: number): void; -->
```ts
const pager = new Pager(canvas, {
  of: () => 8,
  draw: (at) => {
    for (const n of [Math.floor(at), Math.floor(at) + 1]) drawWorld(n, (n - at) * innerWidth);
  },
});
```

It may ask for a page that there is not, such as -1 when the first one is pulled to the right. Draw nothing then.

## Swipe

A `Swipe` only tells how a finger goes. Actions of a game do not need it; give them a `swipe` in [`Controls`](controls.md#swipes).

<!-- given: declare const card: HTMLElement; declare function away(): void; -->
```ts
import { Swipe } from 'syndroo';

const swipe = new Swipe(card, {
  way: 'x',                                            // left and right only, the page scrolls up and down
  move: (x) => { card.style.translate = `${x}px`; },   // how far from where it came down
  end: (x, y, speed) => {                              // let go, and how fast, in pixels a second
    if (Math.abs(x) > 120 || Math.abs(speed) > 500) away();
    else card.style.translate = '';
  },
});
```

`swipe(side)` runs once for each swipe, as soon as its side is clear and before the finger is up. The click that browsers may make of the end of a swipe is kept back. A second finger breaks the swipe off, and `end` then gets 0 for everything.

For other gestures, such as pinching and dragging, see [Everything that fingers do](touch.md).

Tested in Chrome with simulated touches, real keys, a real wheel and a simulated gamepad. Real phones and gamepads have not been tried yet.
