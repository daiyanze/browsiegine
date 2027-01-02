# The screens around a game

Almost every game has a title, a pause and an end, and the same chores with them: it has to pause when the player looks at another tab or the gamepad is gone, its buttons have to work with keys and gamepad, and the hints have to fit the device. `Shell` does all of this once. What the screens look like is still up to your page and its CSS.

::demo shell Catch the blocks: look at another tab in the middle of a round, and the game waits for you on the pause screen

## Shell

Every screen is an element of the page, and one is shown at a time. During `play` all of them are closed.

```html
<section id="title"><button id="start" data-first>Start</button></section>
<section id="paused" hidden><button id="on" data-first>Go on</button> <button id="leave">To the title</button></section>
<section id="done" hidden><button id="again" data-first>Once more</button></section>
```

<!-- given: declare const sim: { over: boolean; step(x: number, jump: boolean): void }; declare function newRound(): void; declare function draw(between: number): void; -->
```ts
import { Loop, Shell } from 'syndroo';

const $ = (id: string) => document.getElementById(id)!;
const shell = new Shell({ title: $('title'), paused: $('paused'), done: $('done') }, {
  jump: { keys: ['Space'], pad: ['south'] },   // actions, written as for Controls
});

const start = () => { newRound(); shell.show('play'); };
$('start').onclick = $('again').onclick = start;
$('on').onclick = () => shell.resume();
$('leave').onclick = () => shell.show('title');

const loop = new Loop((dt) => {
  shell.read(dt);                              // once at the start of every frame
  if (shell.going) loop.steps(dt, () => {      // not while it is paused
    sim.step(shell.controls.move.x, shell.controls.hit('jump'));
    shell.controls.flush();                    // after each step has read what it needs
    if (sim.over) shell.show('done');
  });
  draw(loop.between);
});
loop.start();
```

`Shell` makes the [`Controls`](controls.md) and the [`Menu`](controls.md#menu) itself. Read what the player does from `shell.controls`, and do not make others beside it.

| Name | What it does |
|---|---|
| `show(name)` | Opens a screen: `title`, `play`, `paused`, `done`, or one of your own |
| `pause()`, `resume()` | Pauses, and goes back to the screen before the pause. Outside of a round `pause` does nothing |
| `now` | The screen that is open |
| `playing` | Whether the player steers the game now |
| `going` | Whether the rules go on now |
| `device` | What the player uses now: `keys`, `touch` or `pad` |

## What it does for you

- It pauses when the player goes to another tab, app or window, and waits there until the player goes on. On a touch screen, a keyboard or message of the system that opens does not pause.
- It pauses when the gamepad in use is gone.
- P and the menu button of a gamepad pause and go on, and so does a touch button with `data-b="pause"`. For other keys, write `pause: { keys: ['KeyO'], pad: ['view'] }` among the actions. Escape always pauses and goes back.
- When a screen opens, the focus goes to the button with `data-first`, or else to the first one. Arrow keys, WASD and gamepad move it.
- What is held is let go with every change of screen. Whoever still holds the jump when the game ends does not press the “Once more” that has just appeared.
- The back button of a gamepad goes on from the pause, and from the end to the title. Escape does not close the result.
- Shortcuts for the buttons and one way back on every screen are written in the page, see [shortcuts in menus](shortcuts.md). With a `data-back` button there, Escape leaves the end too.

## Looks for each screen and device

The body has the open screen in `data-screen` and the device in use in `data-device`, ready for CSS:

```css
body:not([data-screen=play]) #hud { display: none; }
body:not([data-device=touch]) #thumbs { display: none; }
[data-device=pad] button:focus { outline: 4px solid #fff; }
```

Write the name of a key as `<kbd data-act="jump"></kbd>`, and the right one is filled in by itself. See [hints](controls.md#hints-for-the-buttons).

## Panels that fit

The same title that is just right on a computer can be three screens long on a phone held sideways. Give a panel `data-fit` and `Shell` makes it fit into the window. It looks again when the window changes, the phone is turned, the language is another or there is more in it.

::demo fit A long menu: open it on its own and make the window taller and lower. The settings become buttons, and come back

```html
<section id="title" data-fit data-close="Done">
  <h1>My game</h1>
  <button id="start" data-first>Start</button>
  <div data-fold="Map" data-once>…</div>    <!-- what not everybody changes, with its name -->
  <div data-fold="Level" data-once>…</div>
  <p data-fold="How to play">…</p>
</section>
```

While there is room, everything is shown. If not, this happens, and stops as soon as it is enough:

1. The panel gets `data-tight`, for your CSS to save space: a smaller title, no decoration.
2. The parts with `data-fold` become buttons, one after the other, the last one first. A button has the name of its part and what is chosen in it, and opens it as a page of its own. So put what is used most first, and leave the buttons for the start and the settings out of it.

| In the page | What it does |
|---|---|
| `data-fit` | On a panel: make it fit into the window |
| `data-close` | On a panel: the words on the button that leads back, else OK |
| `data-fold="name"` | On a part: it may be folded when there is no room |
| `data-once` | On a part: go back as soon as something is chosen |
| `data-now` | On a part: the choice that its button shows. Without it, the words of whatever has `aria-pressed="true"` or `aria-checked="true"` |
| `data-folds` | An empty element: the buttons go in here. Without it, they come before the first part |

Style them with `[data-tight]`, `[data-unfold]` (the buttons), `[data-unfolded]` (the open part) and `[data-fold-close]` (the button that leads back). Escape and the back button of a gamepad close an open part first.

Letters are never made smaller. If a panel does not fit even with every part folded, it still scrolls. So does a part that is too long for a page of its own: split it.

A game without `Shell` makes its own: `const fit = new Fit(panel)`. It has `show(part)`, `close()`, which is false when no part was open, and `stop()`.

### Notches and round corners

`Shell` and `Fit` bring a few styles to begin with: a panel with `data-fit` fills the window, has its content in the middle and keeps clear of the notch of a phone. Any CSS of yours wins over them. For other things at the edge of the screen there are `--safe-t`, `--safe-r`, `--safe-b` and `--safe-l`. The page needs `viewport-fit=cover`:

```css
#hud { position: fixed; top: calc(12px + var(--safe-t)); right: calc(12px + var(--safe-r)); }
```

## More settings

Everything in the third argument may be left out:

<!-- given: import { Shell } from 'syndroo'; declare const title: HTMLElement, paused: HTMLElement, done: HTMLElement, upgrade: HTMLElement, settings: HTMLElement; declare const friends: number; declare function hum(on: boolean): void; -->
```ts
const shell = new Shell({ title, paused, done, upgrade }, {}, {
  during: ['upgrade'],                                  // screens within a round: they can be paused, and the pause leads back
  front: () => (settings.hidden ? null : settings),     // a panel in front of everything, or null
  back: () => { settings.hidden = true; },              // Escape or the back button on it
  alone: () => friends === 0,                           // false while friends play along
  change: (now, was) => hum(now === 'play'),            // with every change of screen
  hints: (device) => console.log(device),               // another device, or other keys
});
```

- When nobody touches the title, the pause or the end for 30 seconds, fewer pictures are drawn to save power, see [Saving power](rules.md#saving-power). If what moves behind your title has to stay smooth, set `picture.doze = 0`.
- While `alone` gives false, nothing pauses by itself. Players can still open the pause screen, but `going` stays true, because the others play on.
- While `front` is open, the game gets no input and the pause key does nothing. The rules go on; call `pause` first to stop them.
- `first` is the screen to begin with, such as `loading`. Without it that is `title`.
- `thumbs`, `save`, `names` and `more` are those of [`Controls`](controls.md).
- With an [`Input`](page.md#input), make the `Shell` before its `attach`; with a `Typing`, make the `Typing` first.
- Call `close` when the game ends while its page stays open.

It was tested in Chrome and Safari, with real keys and simulated touches and gamepads, and in simulated phones and one real iPhone by leaving and coming back. Real Android phones and real gamepads have not been tried.
