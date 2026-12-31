# Settings

How loud, mute, rumble, the language, saving power and other keys: almost every game needs them. `Settings` remembers what the player chose, makes the sounds and keys follow, and makes the buttons on your page of settings work. What that page looks like is still up to your page and its CSS.

::demo settings Open the settings, change the volume or the language, or give “Jump” another key. It is all still there after a reload

## Settings

<!-- given: import { Music, Synth } from 'syndroo'; declare const sound: Synth<'click'>, music: Music<'title'>; declare const title: HTMLElement, paused: HTMLElement, done: HTMLElement, panel: HTMLElement, gear: HTMLElement; declare function speak(): void; -->
```ts
import { Settings, Shell } from 'syndroo';

const settings = new Settings('my-game.settings', {   // the name it is kept under
  sounds: [sound],                 // what “sound” is for: Synth, Clips, Stereo
  music: [music],                  // what “music” is for: Music
  langs: ['en', 'zh'],             // the languages of the game
  usual: { music: 0.5 },           // what it begins with; left out, that is the loudest
  change: (what) => {
    if (what === 'lang') speak();                   // another language: write the words anew
    if (what === 'sound') sound.play('click');      // lets the player hear how loud it is now
  },
});

const shell = new Shell({ title, paused, done }, { jump: { keys: ['Space'], pad: ['south'] } }, {
  save: 'my-game.keys',            // chosen keys are kept under a name of their own
  front: () => settings.front,     // the settings lie in front of everything
  back: () => settings.close(),    // Escape and the back button of a gamepad close them
});
settings.attach(panel, shell.controls);
gear.onclick = () => settings.open();
```

- Open the settings from the title or the pause. In the middle of a round, call `shell.pause()` first.
- When they open the focus goes into them, and when they close it goes back to the button it came from.
- It works without a `Shell` too: give your [`Controls`](controls.md) to `attach`, and `settings.front` to a [`Menu`](controls.md#menu).
- Once your game is out, change neither of the two names, and do not use the name of the game's own save for them.

| Name | What it does |
|---|---|
| `sound`, `music` | The two volumes, 0 to 1, to read or to set |
| `muted` | Silences everything and leaves the volumes where they are |
| `rumble` | Whether anything shakes |
| `fps`, `sharp` | How often a second it draws at most, and how sharp, see [Saving power](#saving-power) |
| `lang` | The language to use now. If the player has not chosen, it is the first of the browser's languages that the game has, or else the first in `langs` |
| `loud('music')` | How loud it is in the end, 0 to 1, for sounds you make yourself |
| `open()`, `close()`, `front` | Opens and closes the page, and gives it while it is open, else `null` |
| `reset()` | Volumes, rumble, power and keys as they were in the beginning. The language stays |
| `show()` | Fills in the page again. Only needed after you have put something new in it |
| `detach()` | For a game that ends while its page stays open |

## Writing the page

It is made of ordinary buttons and sliders with a few attributes, and works with mouse, finger, keyboard and gamepad:

```html
<div id="settings" hidden>
  <p>Sound <button data-set="sound" data-by="-1">−</button> <span data-set="sound"></span> <button data-set="sound" data-by="1">+</button></p>
  <p>Music <input type="range" data-set="music" aria-label="Music"></p>
  <p>Mute <input type="checkbox" data-set="muted" aria-label="Mute"></p>
  <p data-if="rumble">Rumble <button data-set="rumble">Rumble</button></p>
  <p data-if="lang">Language <button data-set="lang" data-to="en">English</button> <button data-set="lang" data-to="zh">中文</button></p>
  <p data-if="keys">Jump <button data-ask="jump"></button> <button data-ask="jump" data-on="pad" data-if="pad"></button></p>
  <button data-do="reset">Reset</button> <button data-do="close">Done</button>
</div>
```

| What you write | What it becomes |
|---|---|
| `data-set="sound"` with `data-by="1"` or `"-1"` | Goes one step with each press, a tenth of the volume. For the language, it goes to the next one |
| `data-set="lang"` with `data-to="en"` | Chooses that one. The chosen one has `aria-pressed="true"` |
| `data-set="muted"` on a button | A switch, with `aria-pressed="true"` while it is on |
| `data-set` on a slider, a tick box or a `<select>` for the language | Just works. An empty `<select>` is filled with all the languages |
| `data-set` on anything else | Shows the value, such as 70%. In CSS `--at` is 0 to 1, for drawing a bar |
| `data-ask="jump"` | Shows the key. When pressed it waits for another one, and has `data-waiting` meanwhile |
| `data-ask="jump"` with `data-on="pad"` | The same for the button of a gamepad |
| `data-do="reset"`, `data-do="close"` | Resets, closes |
| `data-if="rumble"` | Hides the whole row where that setting is of no use |
| `data-if="pad"` | Hidden while there is no gamepad, for the button that changes one of its buttons |

- A gamepad cannot move a slider, so use plus and minus buttons for the volumes, or have both.
- While it waits for a key, Escape or a press elsewhere leaves everything as it was. While it waits for a gamepad button every button counts, so these two are the only ways out. If the new key had another use, the two actions change places.
- A touch screen has no keys to change, so rows with `data-if="keys"` are hidden there. Those with `data-if="rumble"` only show on a touch screen that can shake or with a gamepad.
- For words of your own write `say: (what, value) => …`, for example to show “on” and “off”.
- The volumes go by what an ear hears: set to half, the sound is about a quarter as strong.

## Saving power

`fps` is how many pictures there are in a second at most, and `sharp` how many canvas pixels for each CSS pixel. What the player chooses, `Settings` writes into [`picture`](rules.md#saving-power), and `Loop`, `fillWindow` and `Stage` follow. As long as the player has not chosen, it is as without it.

```html
<p>Pictures a second <button data-set="fps" data-to="0">All</button> <button data-set="fps" data-to="60">60</button></p>
<p data-if="sharp">Sharpness <button data-set="sharp" data-by="-1">−</button> <span data-set="sharp"></span> <button data-set="sharp" data-by="1">+</button></p>
```

- There are 30, 60 and all (0) pictures a second to choose from, and 1, 1.5 and 2 pixels. For others write `fps: [60, 0]` or `sharp: [1.5, 2]`, from less to more.
- With friends in a room there is no limit to the pictures.
- Rows with `data-if="sharp"` are hidden where the screen has no more pixels to show.

## The volumes and your game's own

`Settings` changes the `level` of each sound. `muted` and `volume` still belong to the game and work as before. Turn `music.volume` down for a boss, and what the player set still comes on top.

For sounds you make yourself with Web Audio, read `settings.loud('sound')` in `change`. For rumble, use `controls.rumble` or `pad.rumble`, which do nothing once the player has turned it off.

## One set of settings for many games

When a game is part of a lobby or a collection, the page around it can set things for all games at once:

<!-- given: import { Settings } from 'syndroo'; const settings = new Settings('my-game.settings', { langs: ['zh', 'en'] }); -->
```ts
settings.host({
  volume: 0.5,                 // how loud the whole game is, on top of what the player set in it
  muted: false,                // true silences everything
  rumble: false,               // false: nothing may shake
  fps: 60, sharp: 1.5,         // limits: in the game the player can only choose less
  lang: 'en',                  // sets the language, and the player cannot choose one in the game
  keys: { left: 'KeyJ' },      // keys to begin with, by the name of the action
});
```

- Everything may be left out, and is then up to the player in the game. Each call stands for itself, so call it again with everything whenever something changes outside.
- None of it goes into the game's save. Opened on its own, the game still has the player's settings.
- Keys that the player chose in the game go before those from outside. A reset goes back to those from outside.
- How the page outside tells the game is up to you: for example the `localStorage` of the same site, or `postMessage`.

It was tested only in Chrome, with real keys and a real mouse and simulated touches and gamepads. Safari, real phones and real gamepads have not been tried.
