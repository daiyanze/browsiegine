# Shortcuts in menus

Nobody should have to walk to a button with the arrow keys every time. Write a key on it, and one press does it. On a phone it is tapped as before, and no key is shown.

::demo shortcuts Each button says which key it has. With a gamepad they are the names of its buttons. "Quit" has to be pressed twice

## A key for a button

With a [`Shell`](shell.md) there is nothing to make. Write it in the page:

```html
<section id="title" data-hints>
  <button id="start" data-first>Start</button>
  <button id="rules" data-hot="KeyI" data-hot-pad="view">Rules</button>
  <div id="levels" data-hot="Digit1" data-hot-pad="west"></div>   <!-- the box of a Choice: the next one -->
</section>
```

| In the page | What it does |
|---|---|
| `data-hot="KeyI"` | A key of the keyboard, by its code. Several have a space between them, and the hint shows the first |
| `data-hot-pad="view"` | A button of the gamepad, by the names of [`Pad`](controls.md#pad) |
| `data-hot-less`, `data-hot-pad-less` | The other way, for a group, for tabs or for a slider |
| `data-hot-act="pause"` | This button does the same as an action of the `Controls`. The hint shows the key of that action, also after the player has chosen another one |

- On an ordinary button it presses it. On a box with several of which one is chosen, such as that of a [`Choice`](choice.md), it chooses the next one, goes round at the end and leaves out what is locked. On a slider it goes a step.
- The focus stays where it is when something is chosen, so after another hero Enter is still "Start".
- Only buttons count that are in the open panel, can be seen and are not locked. Nothing happens while somebody types or chooses another key.
- The same key may be on different screens and different tabs.
- Where a menu and an action have the same key, it is the menu's while that is open.
- Do not use these, they are never heard: Enter, Space, Tab, Escape, the arrows, and the cross, the lower and the right button of a gamepad. W, A, S and D work, but then they no longer move the focus, and `check` says so.

## Showing the keys

The name of the key is written to `data-hint` of the button, and to `data-hint-less` for the other way. It follows the device, and on a touch screen it is not there. Your CSS decides how to show it:

```css
[data-hint]:after { content: attr(data-hint); margin-left: 8px; opacity: .6; }
```

Or put `data-hints` on the panel or the `body` for a look that is ready. For another place, write `<kbd data-hint-of="rules"></kbd>`, which gets the key of that button as its text. Without an id it is for the button it is in, and `data-hint-of="levels less"` is for the other way.

When keys get other names, as with another language, call `shell.shortcuts.show()`.

## Going back

Give every panel a button with `data-back`. A finger on it, Escape and the back button of a gamepad then all do the same.

```html
<button data-back>Back</button>
```

| On which screen | Where it leads |
|---|---|
| One of your own | To the one before, with the focus on the button it was on |
| `paused` | On with the game |
| `done` | To the title |
| A panel in `front` | It runs your `back` |

Where the button's own `onclick` does all of it, write `data-back="own"`. The closing buttons of `Settings`, of a `Guide` and of a part folded by `Fit` are like that already. Panels without `data-back` are as they were.

## Buttons that ask twice

For what cannot be undone, such as starting over or leaving, there is `data-sure`:

```html
<button id="quit" data-hot="KeyR" data-sure="Press again">Quit</button>
```

The first press only changes the words, and the second one does it. After three seconds, or when the panel closes, the words are back. It is the same for clicks, shortcuts and a gamepad. Two quick clicks of a finger that slipped count as one, and so does holding Enter. While it waits, the button has `data-asking` for the styles.

## One stop for a row

A short list such as the level can be one place for the focus: up and down go to another row, left and right choose at once, and nothing has to be confirmed.

<!-- given: declare const $: (id: string) => HTMLElement; -->
```ts
import { Choice } from 'syndroo';

const level = new Choice($('levels'), { of: ['easy', 'normal', 'hard'], row: true });
```

Two buttons around a value, such as the volume, are written in the page:

```html
<div data-row tabindex="0" aria-label="Volume" data-hot="KeyV">
  <button data-set="sound" data-by="-1">−</button> <span data-set="sound"></span> <button data-set="sound" data-by="1">+</button>
</div>
```

Leave `row` out for large tiles such as heroes, where each is a place of its own.

## Tabs

When a panel has too much in it, split it into pages with names:

```html
<div id="tabs" data-hot="KeyE" data-hot-less="KeyQ" data-hot-pad="r1" data-hot-pad-less="l1">
  <button data-tab="game">This round</button> <button data-tab="heroes">Heroes</button>
</div>
<div id="game">…</div>
<div id="heroes">…</div>
```

<!-- given: declare const $: (id: string) => HTMLElement; -->
```ts
import { Tabs } from 'syndroo';

const tabs = new Tabs($('tabs'), { save: 'my-game.tab' });   // save may be left out
```

| Name | What it does |
|---|---|
| `now` | Which page it is |
| `show(id)` | Shows a page |
| `change(id)` | An option: runs after each change |
| `close()` | For a game that ends while its page stays open |

What was chosen on the other pages stays, and each remembers where the focus was. Style the buttons with `[aria-selected=true]`.

For a long grid that follows the finger there is [`Pager`](pager.md). Where a panel has both, give the `Pager` other keys, such as `keys: ['KeyZ', 'KeyX'], pad: ['l2', 'r2']`, and its usual L1 and R1 are free for the tabs.

## Checking it in a test

Open a panel and call `shell.check()`. It gives an empty list when all is well:

<!-- given: import type { Shell } from 'syndroo'; declare const shell: Shell<'heroes'>; -->
```ts
for (const name of ['title', 'heroes', 'paused', 'done'] as const) {
  shell.show(name);
  for (const t of shell.check({ bare: true, far: 6, rows: 7 })) console.log(name, t.text);
}
```

| `what` | What it is about |
|---|---|
| `twice` | One key in two places, or also on an action such as the pause |
| `taken` | A key that moves, agrees or goes back |
| `unknown` | No such key, such as `R` instead of `KeyR` |
| `lost` | The focus does not get there and there is no shortcut, or it can be clicked but is no button |
| `back` | No button with `data-back`. The title needs none |
| `bare` | No shortcut. Only with `bare: true`, and not for the one with `data-first` |
| `far` | More presses than this from where the focus begins. What has a shortcut does not count |
| `rows` | More rows of buttons than this on one page |

`on` is `keys`, `pad` or `touch`, and `of` are the elements. Tabs that are not open are checked too. It cannot find a `<div>` that became clickable with `addEventListener`, so use a `<button>` for everything that can be pressed.

## Without a Shell

A game that has its own screens, such as a card game, makes one itself:

<!-- given: import { Controls } from 'syndroo'; declare const controls: Controls<never>; declare const panel: HTMLElement; declare function closePanel(): void; -->
```ts
import { Menu, Shortcuts } from 'syndroo';

const open = () => (panel.hidden ? null : panel);
const menu = new Menu(controls.pad, open, () => shortcuts.back());
const shortcuts = new Shortcuts(controls, { open, back: closePanel, menu });

function frame(dt: number): void {
  controls.read();
  menu.read(dt);
}
```

With `menu`, the arrow keys and WASD move the focus too, and Enter presses the one with `data-first` while nothing has the focus. Escape goes back; write `escape: false` if the game listens for it itself. The check is `shortcuts.check()`.

Tested in Chrome with real keys, a simulated touch screen and a simulated gamepad. Real phones, real gamepads and the remote control of a television have not been tried.
