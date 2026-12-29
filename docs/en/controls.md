# Controls

On a page of your own, `Keys` reads the keyboard and `Thumbs` reads touch. When your game runs on somebody else's page, use [`Input`](page.md#input) for both, because it keeps what the player does from that page.

::demo controls A, D and space on a computer, twice for a double jump, or two thumbs on a phone

## Keys

It turns keys into actions, and the rules only know the actions. Keys go by their [`KeyboardEvent.code`](https://developer.mozilla.org/docs/Web/API/KeyboardEvent/code), which is a place on the keyboard, so WASD stays in the same place on every layout.

```ts
import { Keys } from 'browsiegine';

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
import { onPress } from 'browsiegine';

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
import { Thumbs } from 'browsiegine';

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
