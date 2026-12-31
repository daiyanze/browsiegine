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

## Looks for each screen and device

The body has the open screen in `data-screen` and the device in use in `data-device`, ready for CSS:

```css
body:not([data-screen=play]) #hud { display: none; }
body:not([data-device=touch]) #thumbs { display: none; }
[data-device=pad] button:focus { outline: 4px solid #fff; }
```

Write the name of a key as `<kbd data-act="jump"></kbd>`, and the right one is filled in by itself. See [hints](controls.md#hints-for-the-buttons).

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

- While `alone` gives false, nothing pauses by itself. Players can still open the pause screen, but `going` stays true, because the others play on.
- While `front` is open, the game gets no input and the pause key does nothing. The rules go on; call `pause` first to stop them.
- `first` is the screen to begin with, such as `loading`. Without it that is `title`.
- `thumbs`, `save`, `names` and `more` are those of [`Controls`](controls.md).
- With an [`Input`](page.md#input), make the `Shell` before its `attach`; with a `Typing`, make the `Typing` first.
- Call `close` when the game ends while its page stays open.

It was tested only in Chrome, with real keys and simulated touches and gamepads. Safari, real phones and real gamepads have not been tried.
