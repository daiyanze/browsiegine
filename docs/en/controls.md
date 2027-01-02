# Controls

`Controls` makes one set of actions out of keyboard, mouse, touch and gamepad: your game says “jump”, “fire” and “move” once, and players use whatever they have. To use only one of them there are [`Keys`](#keys), [`Thumbs`](#thumbs) and [`Pad`](#pad).

::demo controls Play with keys, two thumbs or a gamepad, and jump twice; in the settings you can choose your own keys, which are still there after a reload

## Controls

<!-- given: declare const thumbs: import('syndroo').Thumbs<any>; declare function pause(): void; -->
```ts
import { Controls } from 'syndroo';

let playing = true;
const controls = new Controls({
  jump: { keys: ['Space'], pad: ['south'] },
  fire: { keys: ['KeyJ', 'Mouse0'], pad: ['r2'] },
  pause: { keys: ['KeyP'], pad: ['menu'], run: () => pause() },   // a command, which runs when pressed
}, {
  on: () => playing,               // whether the game listens now
  thumbs,                          // for touch, see Thumbs below; leave it out for none
  save: 'my-game.controls',        // the name under which the player's own keys are kept
  change: (lost) => {              // another device or other keys: time for new hints
    document.body.dataset.device = controls.device;
    controls.caps();
    if (lost) pause();             // the gamepad in use is gone
  },
});

function frame(): void {
  controls.read();                 // once at the start of every picture
}
function step(): void {
  const { x, y } = controls.move;  // where to go, length 0 to 1, down is positive
  const jump = controls.hit('jump');    // true only in the step after the press
  const fire = controls.down('fire');   // true for as long as it is held
  controls.flush();                // after each step has read what it needs
}
```

- Walking is there already: WASD, the arrows, the cross, the left stick and the left thumb all become `move`. They are the four actions `up`, `down`, `left` and `right`. Name one of them to change it, or give it `{}` for none. If another action uses W, then W no longer walks.
- Two directions at once are not faster: `x` and `y` are about 0.7 each. A game that only knows left and right gives `up` and `down` a `{}`.
- `aim` is the right stick, or a right thumb beside the buttons.
- A touch button has the name of its action in `data-b`, such as `data-b="jump"`.
- Keys go by their [`KeyboardEvent.code`](https://developer.mozilla.org/docs/Web/API/KeyboardEvent/code), the mouse has `Mouse0` (left), `Mouse1` (middle) and `Mouse2` (right), and a gamepad has [names by where the buttons are](#pad).
- An action with `run` is a command. It also runs while `on` returns false, which suits pause and mute.
- When `on` turns false, everything that is held is let go, and has to be pressed anew afterwards.
- For menus use `new Menu(controls.pad, …)`, see [`Menu`](#menu).
- Once `Controls` has your `Thumbs`, do not call its `take` yourself. `turned`, `poked` and the others work as before.

### Hints for the buttons

`device` is what the player uses now: `keys` (keyboard and mouse), `touch` or `pad`. As soon as that changes, `change` runs.

Write `<kbd data-act="jump"></kbd>` in your page, and `caps()` fills in what to press now: Space on a keyboard, A on an Xbox gamepad, ✕ on one for PlayStation. `data-act="move"` is for walking. For a whole sentence there is `fill('{jump} to jump')`. With touch they stay empty, because the buttons say it themselves.

For words of your own, add `names: { Space: 'Space bar', Mouse0: 'Click' }` to the second argument.

### Keys of the player's own

<!-- given: declare const controls: import('syndroo').Controls<'jump'>; declare const button: HTMLElement; -->
```ts
button.onclick = async () => {
  button.textContent = 'Press a key…';
  await controls.ask('jump');              // waits for the new key or button
  button.textContent = controls.cap('jump');
};
```

- If another action has that key already, the two change places.
- Esc changes nothing and gives false, and so does `cancel()`.
- Keyboard and gamepad are changed one at a time, whichever the player presses. Mouse and touch buttons cannot be changed.
- `cap('jump', 'keys')` and `cap('jump', 'pad')` give the names on both, for a page of settings.
- `ask('jump', 'pad')` only waits for the gamepad, `ask('jump', 'keys')` only for the keyboard.
- `suggest({ left: 'KeyJ' })` changes the keys to begin with, such as those a player has set for all games at once. What the player chose in this game goes first.
- After a change none of the old keys of that action work, a second one such as an arrow included. Before a hint names two keys, see with `keys('left')` whether both are still there.
- `reset()` goes back to the keys to begin with.
- A page where players see and change all of their keys is there ready made: [`Guide`](guide.md). [`Settings`](settings.md) can take care of the whole page of settings.
- With `save` they are remembered. Never change that name once your game is out.

### Swipes

In games without buttons on a phone, such as 2048 or a runner, a swipe is an action. `swipe` says over which element:

<!-- given: import { Controls } from 'syndroo'; declare const board: HTMLElement; -->
```ts
const controls = new Controls({
  jump: { keys: ['Space'], pad: ['south'], swipe: 'up' },   // swiping up jumps as well
}, { on: () => true, swipe: board });
```

- A way that no other action asks for is `left`, `right`, `up` or `down`. Keys, gamepad and swipes are then read alike: `controls.hit('left')`.
- It counts as soon as its side is clear, before the finger is up. Each swipe counts once and is never held.
- On a touch screen the hint of an action with `swipe` is an arrow, such as ↑.
- Do not put `Thumbs` and `swipe` on the same place: a thumb that pushes the stick would also swipe.
- For a tap, a double tap or a finger that is held, write `touch`, see [Everything that fingers do](touch.md#as-actions).
- For menus and levels that turn page by page, use a [`Pager`](pager.md). Its pages follow the finger.

### Shaking

`controls.rumble(0.5, 0.1)` shakes the gamepad at half its strength for a tenth of a second, or the phone when it is played by touch. Not every gamepad and browser can, and pages on an iPhone cannot, so never let it be the only sign of something.

### Other sources

`more` takes anything else that points somewhere, such as how a phone is tilted, or the stick of an [`Input`](page.md#input). Give a direction with a length from 0 to 1, or `null`:

<!-- given: import { Controls, Input } from 'syndroo'; declare const input: Input; -->
```ts
const controls = new Controls({ jump: { keys: ['Space'] } }, {
  on: () => true,
  more: { move: () => input.push() },
});
input.attach();   // after the Controls are made
```

The `acts` in `more` gives the names of the actions that are held down, so that buttons can come from elsewhere too, such as [another phone](remote.md): `acts: () => remote.take()`.

### Which devices work

- Keyboard, mouse, touch, and the gamepads that the browser knows, see [what browsers do not allow](#what-browsers-do-not-allow).
- Whatever passes for a keyboard or a standard gamepad works too, as many arcade sticks do. The arrows and the OK button of a television's remote control can be used if its browser sends them to the page as arrow keys and `Enter`. Neither has been tried on a real one.
- Steering wheels and unusual gamepads do not work yet.

## Keys

Only the keyboard. When your game runs on somebody else's page, use [`Input`](page.md#input) instead, for touch as well, because it keeps what the player does from that page.

It turns keys into actions, and the rules only know the actions. Keys go by their [`KeyboardEvent.code`](https://developer.mozilla.org/docs/Web/API/KeyboardEvent/code), which is a place on the keyboard, so WASD stays in the same place on every layout.

```ts
import { Keys } from 'syndroo';

let playing = true;
const keys = new Keys({ KeyA: 'left', KeyD: 'right', Space: 'jump' }, () => playing);

function step(): void {
  const side = keys.axis('left', 'right');   // -1, 0 or 1, and of both the later one counts
  const jump = keys.hit('jump');             // true only in the step after the press
  const hold = keys.down('jump');            // true for as long as it is held
  keys.flush();                              // after each step has read what it needs
}
```

- A key that went down and up again between two pictures still counts.
- Call `flush` at the end of every step, or `hit` stays true.
- The second argument says whether the game wants the keyboard now. While it returns false, keys go to the page as usual.
- Call `clear` when you open a menu, so that no key stays down.

Commands such as pause and mute are not part of the rules. Use `onPress` for them:

<!-- given: declare function pause(): void; -->
```ts
import { onPress } from 'syndroo';

onPress((e) => { if (e.code === 'KeyP') pause(); });
```

## Thumbs

The stick begins wherever the left thumb lands. The right one has buttons and may slide from one to the next. Your page needs these elements, and your CSS decides how they look. A button that is down and a stick in use get the class `on`:

```html
<div id="pad">
  <div id="stick"><i></i></div>
  <button data-b="jump">Jump</button>
  <button data-b="fire">Fire</button>
</div>
```

<!-- given: declare const sound: { wake(): void }; -->
```ts
import { Thumbs } from 'syndroo';

const thumbs = new Thumbs<'jump' | 'fire'>(
  document.querySelector('#pad')!, document.querySelector('#stick')!,
  () => sound.wake(),   // a phone lets sound begin only inside a touch
);

function step(): void {
  const stick = thumbs.pulled;      // { dx, dy }, at most 46 pixels, or null
  const buttons = thumbs.take();    // those that are down, and those just tapped
  if (buttons.has('fire')) { /* … */ }
}
```

`#pad` has to cover all of the area that can be touched, with `touch-action: none`.

In some games the right thumb also looks around or aims. That is what the right side is for wherever there is no button:

| Name | What it tells |
|---|---|
| `turned()` | How far the right thumb moved since you last asked, to turn the view by |
| `aimed` | The right thumb as a second stick, used like `pulled` |
| `poked()` | Whether it was a short tap |
| `landed()` | Whether it has just come down |
| `side` | How much of the width belongs to the left thumb, 0.55 unless you change it |

With `data-look` on a button, the finger that holds it can look around as well.

## Pad

Gamepads. It works like `Keys`, turning buttons into actions, and adds the two sticks.

::demo pad Connect a gamepad and press any button, and the hints change to it; without one the keyboard works too

```ts
import { Pad } from 'syndroo';

let playing = true;
const pad = new Pad({ south: 'jump', r2: 'fire' }, () => playing, (lost) => {
  document.body.classList.toggle('gamepad', pad.active);   // other hints
  pad.caps();
  if (lost) playing = false;                               // the gamepad is gone: time to pause
});

function frame(): void {
  pad.read();                                // once at the start of every picture
  if (pad.pressed('menu')) playing = !playing;
}
function step(): void {
  const { x, y } = pad.left;                 // the left stick, length 0 to 1, down is positive
  const jump = pad.hit('jump');              // as with Keys
  const fire = pad.down('fire');
  pad.flush();                               // after everything in the step has been read
}
```

- Buttons are named by where they are, because every maker prints something else on them: `south` is A on Xbox, ✕ on PlayStation and B on Switch.
- Call `read` once a picture and `flush` once a step. If a picture has no step, presses wait for the next one, so none is lost.
- `pressed` does not care whether the game is running, which suits commands such as pause. `pull('r2')` is how far the trigger is pulled.
- A small circle in the middle of the stick does not count, so nobody walks off when it is let go.
- `active` tells whether the player is using the gamepad now. The keyboard, the mouse or a touch makes it false, the next press on the gamepad true again.
- Together with [`Input`](page.md#input), make the `Pad` before you call `attach`, and call `close` at the end.

Where the buttons are and what they are called:

| Name | Xbox | PlayStation | Switch |
|---|---|---|---|
| `south` `east` `west` `north` | A B X Y | ✕ ○ □ △ | B A Y X |
| `l1` `r1` | LB RB | L1 R1 | L R |
| `l2` `r2` | LT RT | L2 R2 | ZL ZR |
| `view` `menu` | ⧉ ☰ | Create, Options | − + |
| `l3` `r3` | press the stick | press the stick | press the stick |
| `up` `down` `left` `right` | cross | cross | cross |

### Hints on the screen

`cap('south')` gives what is printed on that button of this gamepad. In a page it is easier to give an element `data-cap="south"` and call `caps()`, which fills in all of them. For a whole sentence there is `fill('{south} to jump')`. Besides the buttons you can write `lstick`, `rstick` and `cross`, and `yes` and `no`, which agree and go back; on Switch these two are the other way round.

### What browsers do not allow

- A page only learns of a gamepad after a button on it has been pressed.
- Only gamepads that the browser knows count, those whose `mapping` is `standard`. On others the buttons may be anywhere, so they are ignored. On Android those with an empty `mapping` count too, if they have at least 16 buttons and 4 axes: Chrome puts their buttons in the standard order without saying so.
- Only pages on https or on your own computer can rely on it. In a frame on another site, give the frame `allow="gamepad"`.

## Typing

A line to type in during a game, for instance for a [chat](lan.md#writing). The line belongs to your page; `Typing` decides when it shows and who gets the keys.

```html
<form id="chat"><input maxlength="120" aria-label="Chat"><button>Send</button></form>
<button id="write">Chat</button>
```

<!-- given: import type { Chat } from 'syndroo/lan'; declare const chat: Chat, playing: boolean; -->
```ts
import { Typing } from 'syndroo';

const typing = new Typing(document.querySelector<HTMLInputElement>('#chat input')!, {
  on: () => playing,                            // whether Enter may open it now
  say: (text) => chat.say(text) !== 'soon',     // false leaves the line open
});
document.querySelector<HTMLElement>('#write')!.onclick = () => typing.open();
```

- On a computer Enter opens it, and once more sends and closes it. `Esc` or a press elsewhere closes it and keeps what was typed.
- While the player types, the game gets no keys, and those held down are let go first, so nobody walks on. `Keys` and `Input` need nothing else for it.
- The Enter that picks a word in Chinese, Japanese or Korean does not send.
- Phones have no Enter key to begin with. Give them a button that calls `open`, from a press, or no keyboard shows.
- In a `form`, all of the form is shown and hidden. Its other buttons leave the keyboard of a phone open.
- That keyboard covers the lower half of the screen, so put the line at the top. With letters smaller than 16 pixels an iPhone zooms in.
- Next to an `Input`, make it before the `attach`.
- This has been tested in Chrome, Safari and simulated phones, and in English on one real iPhone. Its Chinese and Japanese keyboards and a real Android phone have not been tried.

## Menu

Menus made of ordinary buttons, used with a gamepad. The cross or the left stick moves the focus, one button clicks, and the right stick scrolls. The buttons stay as they are, and their `click` runs as before.

<!-- given: import { Pad } from 'syndroo'; declare const pad: Pad; declare const panel: HTMLElement; declare function resume(): void; -->
```ts
import { Menu } from 'syndroo';

const menu = new Menu(pad, () => (panel.hidden ? null : panel), resume);

function frame(dt: number): void {
  pad.read();
  menu.read(dt);
}
```

- The second argument gives the panel that is open now, or `null`. Buttons outside of it are never touched.
- The third is what the button that goes back does.
- On a slider or a list to choose from, left and right change its value.
- Arrow keys, shortcuts and Escape are for [`Shortcuts`](shortcuts.md#without-a-shell).
- When a panel opens, the focus is where the game has put it, else on the element with `data-first`, else on the first one. In that case the first press only shows where it is.
- How the focus looks is up to you, for example `.gamepad button:focus { outline: 3px solid #fff }`.

For a menu that is drawn, or a cursor on a grid, there is `new Nudges(pad)`: `read(dt)` tells once a picture which way to go, repeats while the direction is held, and gives `null` when there is nothing to do. `ahead(elements, from, way)` picks the nearest of some elements in that direction.
