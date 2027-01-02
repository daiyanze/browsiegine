# The controls page

Whoever forgets a key in the middle of a round needs a place to look. `Guide` is that page, ready made: it lists what the game can do with the buttons as they are now. It follows another device and another key at once, and a key that feels wrong can be changed right there.

::demo guide Press O for the controls and click a key to change it. With a gamepad or a touch screen the page changes along

## Guide

<!-- given: declare const title: HTMLElement, paused: HTMLElement, done: HTMLElement; -->
```ts
import { Guide, Shell } from 'syndroo';

const guide = new Guide({
  rows: (device) => [                      // each line: what it does, and with the buttons of which actions
    { what: 'walk', acts: 'move', says: device === 'touch' ? 'Left thumb' : undefined },
    { what: 'jump', acts: 'jump' },
    { what: 'aim', says: { keys: 'Mouse', pad: '{rstick}', touch: 'Drag on the right' }[device] },
    { what: 'pause', acts: 'pause' },
  ],
  words: () => ({ title: 'Controls', close: 'Done' }),   // English is there already
});
const shell = new Shell({ title, paused, done }, { jump: { keys: ['Space'], pad: ['south'] } }, {
  save: 'my-game.keys',                    // where the keys of the player are kept
  front: () => guide.front,                // it lies in front of everything
  back: () => guide.close(),               // Escape and the back button of a gamepad close it
});
guide.attach(shell);
```

Put a button on the title and one on the pause page. Its words are written for you:

```html
<button data-guide-open></button>
```

### How it opens

| With | How |
|---|---|
| Keyboard | O at any time. A round pauses first, and goes on when the page is closed |
| Gamepad | The upper button (Y on Xbox, △ on PlayStation) on the title and the pause page. In a round that button belongs to the game |
| Mouse, touch | Every button with `data-guide-open` |

- The same buttons, Escape and the back button of a gamepad close it.
- If the game itself uses O, the game keeps it and only the buttons open the page. `key: 'KeyU'` chooses another one.
- With friends, where `alone` of the `Shell` gives false, the round does not stop for it.

### What a line says

- `acts` are actions of [`Controls`](controls.md), one or several. Each becomes a key that can be clicked, and then waits for the new one. `move` is all four ways; on a gamepad it is the left stick, which cannot be changed.
- `says` is for what `Controls` knows nothing of, such as the mouse and gestures. It comes before the keys and cannot be changed. For a gamepad it may hold [names of buttons](controls.md#hints-on-the-screen) such as `{rstick}`.
- On a touch screen a line without `says` shows what stands on the button that has the action in `data-b`. With neither, the line is left out.
- `rows` is told the device in use, so the three may be written quite differently.
- If the new key belonged to another action, the two change places. Buttons of the mouse always keep working; a key that is chosen comes before them.

`rows` and `words` are asked anew each time, so let them follow the language, and call `guide.show()` after it has changed.

### Other options

| Name | What it does |
|---|---|
| `when` | While it gives false, the page does not open |
| `stop` | What to do before it opens; it gives what to do after it was closed. With a `Shell` that is to pause and go on |
| `resetKey`, `resetPad` | Shortcuts for the button that puts everything back, see [shortcuts in menus](shortcuts.md). With `data-hot-act="guide"` on a button that opens the page, its key is shown like those of the others |
| `change` | After the player has changed a button |
| `open()`, `close()`, `front` | Opens it, closes it, and the page while it is open, else `null` |
| `detach()` | For a game that ends while its page stays open |

Without a `Shell`, call `guide.attach(controls)` and do four things yourself: let `on` of the `Controls` give false while `guide.front` is open, give `guide.front` to the [`Menu`](controls.md#menu), pause in `stop`, and call `guide.close()` on Escape.

### How it looks

The page brings styles, and all of your own win over them. For the colours and the size of the letters alone, set these:

```css
[data-guide] { --guide-back: #1b2438; --guide-ink: #fff; --guide-key: #ffffff26; --guide-on: #ffd23d; --guide-size: 16px; }
```

If there is too much for the window it scrolls, and the button that closes it stays in sight.

A game that has a [page of settings](settings.md) needs no keys on it any more.

It was tested in Chrome with real keys and a real mouse, and a touch screen and a gamepad made up by the test, not yet with a real phone or gamepad.
