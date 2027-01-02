# Choosing the hero, the level and the map

A title has groups of buttons of which one is chosen: the hero, the level, the map. A `Choice` takes care of one group: it marks the one that is chosen, locks what may not be had yet, and remembers what the player chose last time. What the buttons look like is still up to your page and CSS.

::demo choice Choose a hero, a level and a map. Play once and the moon is unlocked. What you chose is still there after a reload

## Choice

<!-- given: import { Synth } from 'syndroo'; declare const sound: Synth<'click'>; declare function start(): void; declare function portrait(h: string): HTMLCanvasElement; declare const heroName: Record<string, string>, about: HTMLElement; declare const wins: number; -->
```ts
import { Choice } from 'syndroo';

const $ = (id: string) => document.getElementById(id)!;

const level = new Choice($('levels'), {
  of: ['easy', 'normal', 'hard'],                  // what there is
  usual: 'normal',                                 // the one to begin with, else the first
  save: 'my-game.level',                           // the name under which it is kept
  draw: (v) => ({ easy: 'Easy', normal: 'Normal', hard: 'Hard' })[v]!,
});

const hero = new Choice($('heroes'), {
  of: ['fox', 'bear', 'owl'],
  save: 'my-game.hero',
  may: (h) => h !== 'owl' || wins >= 3,            // the owl takes three wins
  draw: (h) => [portrait(h), heroName[h]],         // what is in the button: words, a picture, or several of them
  name: (h) => heroName[h],                        // where there is only a picture: for screen readers and the mouse
  change: (h) => { about.textContent = heroName[h]; },
  press: () => sound.play('click'),
  twice: () => start(),                            // a double click starts at once
});
about.textContent = heroName[hero.value];          // change does not run for the one to begin with
```

The page only needs an empty box: `<div id="levels" aria-label="Level"></div>`.

| Name | What it does |
|---|---|
| `value` | What is chosen. It can be written too; what is not in the list or is locked is not taken |
| `show()` | Asks `of`, `may`, `draw` and `name` again. Call it when the language, what is locked or the list has changed. The buttons stay, and the focus with them |
| `close()` | For a game that ends while its page stays open |

| Option | What it does |
|---|---|
| `of` | The values: texts, numbers or true and false. A function where they change, such as with heroes from a mod |
| `may` | Whether one may be chosen now. Where the chosen one no longer may, `usual` takes its place, or else the first that may. Where none may, it stays, for guests who only watch what the host chooses |
| `change(value, hand)` | Another one is chosen. `hand` is true when the player pressed it, and false when the program did it or the old one may no longer be chosen |
| `press` | Each press, also on the one that is chosen already, for a sound |
| `was` | Instead of `save`, for a game that keeps it itself: what was kept, as it is. A value from an old save that is gone is ignored |

- Each `save` needs a name of its own. Never change it once the game is out.
- Where one group changes what another may offer, call the other one's `show()` in `change`.
- Mouse, touch and keyboard need nothing more. A gamepad needs a [`Shell`](shell.md) or a [`Menu`](controls.md#menu): moving only goes there, and pressing chooses.

For a short row in which left and right choose at once, write `row: true`. For one press from anywhere, put `data-hot` on the box, or give each button one with `key` and `pad`, see [shortcuts in menus](shortcuts.md).

## How it looks

| In the CSS | What it is |
|---|---|
| `#levels [aria-pressed=true]` | The one that is chosen |
| `#levels button:disabled` | The locked ones |
| `#levels [data-value=hard]` | A certain one |

To give a button a class, do it in `draw`, which gets the button as its second argument. The buttons can also be in the page already, each with a `data-value`, and without `draw`:

```html
<div id="levels" aria-label="Level">
  <button data-value="easy">Easy</button>
  <button data-value="normal">Normal</button>
  <button data-value="hard">Hard</button>
</div>
```

Where there is not enough room, give the box `data-fold` and `data-once`. The [`Shell`](shell.md) makes it one button then, and it closes by itself once something is chosen.

It is for one of several only. Where several are taken at once, such as five skills, write that yourself.

It was tested in Chrome with real keys and a real mouse, and a touch screen and a gamepad made up by the test, not yet with a real phone or gamepad.
