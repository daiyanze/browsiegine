# Rules and pictures

Some screens show 60 pictures a second and some 144, and now and then one comes late. If the rules follow the picture, the same jump goes higher on one computer than on another. So keep the two apart: the rules go in fixed steps, and the picture is drawn as often as the screen likes.

## Loop

<!-- given: declare const sim: { step(i: unknown): void }; declare function read(): unknown; declare function draw(between: number, dt: number): void; -->
```ts
import { Loop } from 'syndroo';

const loop = new Loop((dt) => {
  loop.steps(dt, () => { sim.step(read()); });   // rules, 60 steps a second
  draw(loop.between, dt);                         // picture, between the last two steps
});
loop.start();
```

`dt` is the time since the last picture in seconds, 0.1 at most, so a game does not leap ahead when its tab comes back. `new Loop(frame, 30)` makes it 30 steps a second.

| Method | When to use it |
|---|---|
| `start`, `stop` | To begin and to end |
| `steps(dt, step)` | Runs as many steps as are due. Pass `dt / 2` for slow motion, and do not call it while paused |
| `between` | Where the picture is between the last two steps, 0 to 1 |
| `rest` | After a pause, so that the pause does not count |
| `reset` | For a new round, so that nothing is left over from the last one |
| `due(moves)` | Whether this frame needs a picture, see [Saving power](#saving-power) |

A game that needs no fixed steps can use `dt` alone and never call `steps`.

## Drawing between two steps

There are only 8 steps a second below. The pink ball is drawn where the last step left it, the yellow one between the last two.

::demo between Without drawing in between above, and with it below

To do this, remember the old position at the beginning of each step and draw at `old + (new - old) * loop.between`. The price is that the picture is up to one step behind the rules, about 17 milliseconds at 60 steps.

## Saving power

The picture behind a pause does not move, but drawing it anew for every frame takes as much power as playing. Ask `due` whether this frame needs one:

<!-- given: import { Loop } from 'syndroo'; declare const sim: { step(i: unknown): void }; declare function read(): unknown; declare function draw(between: number, dt: number): void; declare const playing: boolean; -->
```ts
const loop = new Loop((dt) => {
  if (playing) loop.steps(dt, () => { sim.step(read()); });
  if (loop.due(playing)) draw(loop.between, dt);
});
```

You tell it whether anything moves now. After that it still says yes for half a second, and again for half a second when the window changes or the player presses something, so another size of the window leaves no empty canvas. A demo behind the title moves, and so does a round with friends that goes on.

During play the power goes into how often a second you draw, and how many pixels each time. Both can have a limit, for the whole page:

```ts
import { picture } from 'syndroo';

picture.fps = 60;      // at most 60 pictures a second; 0 is as many as the screen shows (the default)
picture.sharp = 1.5;   // at most 1.5 canvas pixels for each CSS pixel; 2 by default
```

- `Loop` leaves out the frames beyond `fps`, and the rules run just as fast. On a 120 Hz screen, 60 means half as many pictures, and it feels a little less direct, so it is best left to the player, see [Settings](settings.md#saving-power).
- While a room with friends is open, `fps` does nothing, or everybody would see the others later. A game that is connected in another way than by a `Room` sets `picture.together = true` for as long as it is.
- `fillWindow` and `Stage` go by `sharp` themselves. When you change it the window gets a `resize`, and the canvas is sized anew. If you size a canvas yourself, use `picture.scale()` in place of `devicePixelRatio`.

Phones are often just left lying with the game open. When nobody has touched the title, the pause or the end for 30 seconds, `Loop` goes down to 12 pictures a second: what moves still moves, only less smoothly. A finger, the mouse, a key or a gamepad brings all of them back. With [`Shell`](shell.md) there is nothing to write. Without it, say when the game waits for the player:

<!-- given: import { picture } from 'syndroo'; declare const playing: boolean; -->
```ts
picture.calm = !playing;   // it only waits for the player now, as behind a title
picture.doze = 60;         // after so many seconds without a touch, 30 by default; 0 is never, such as for a title that is a film
```

- It never happens during play, nor while playing with friends.
- `dt` gets longer, so the rules and whatever moves by time go just as fast. What moves by counting frames gets slower: let it go by `dt`.
- It is only about `Loop`. If you call `requestAnimationFrame` yourself, look at `picture.dozing` and draw less while it is true. CSS animations go on as they are.

## Less sharp rather than slow

A weaker phone, or one that got warm, may not manage all the pixels in time. Better a little soft than stuttering. With one line a 2D game looks after that by itself:

```ts
import { autoSharp } from 'syndroo';

autoSharp();
```

::demo sharp Hold the picture, and every pixel seems to take long. The number is how sharp it is: it falls after two seconds, and comes back once you let go

- Two seconds with fewer than about 48 pictures each, and it goes a step down, with a fifth fewer pixels along each side. It never goes below half, nor below 0.75 canvas pixels for each CSS pixel, so words can still be read.
- After 8 good seconds it tries a step up. If that is slow again it goes back, and waits twice as long before the next try, up to 5 minutes, so it does not keep changing.
- Where fewer pixels do not help, everything is as it was. That is so on a phone that saves its battery and shows only 30 pictures a second, and when it is the rules that take long. For the two or three seconds of the try the picture is softer, and then it is left alone for at least 30.
- It tells the pace from a `Loop` that was started, and the `resize` event makes the canvas take its new size, so size it in there with `fillWindow` or `picture.scale()`. It is off by default, and `autoSharp(false)` ends it.
- `picture.eased` is how much is left, 1 for all of it.
- On a page with a `Stage` it does nothing. For 3D there is [`stage.ease`](solid.md), which goes by the same rules and leaves the words on top sharp.

Sound needs nothing from you: after 20 seconds of silence `Synth`, `Clips` and `Stereo` turn the sound card off, and the next sound turns it on again. When another tab or app is in front they do not wait for those 20 seconds, and what is heard just then goes on for a second at most. The [microphone and the camera](sense.md#out-of-sight) close as well, and open again when the player is back.

## One convention

The engine does not force this on you, but saves, replays and [playing together](lan.md) get much easier if you keep to it:

- The rules read the input and the state, never the clock, the picture or the size of the window.
- The rules do not use `Math.random` but [an Rng with a seed](save.md).
- The state is plain data that goes straight into `JSON.stringify`.
- How long a key is held is counted by the rules in steps. The input only says whether it is down now.

Then the same seed and the same input always give the same game.

[Effects](draw.md#bits) use `Math.random`, so the rules must not read them.

## Coordinates

| World | x | y | z |
|---|---|---|---|
| Flat games, web pages | right | down | |
| A field at a slant, and the ball | right | towards the camera | up |
| Grid and 3D | right | up | towards the camera |

How big one unit is, is up to the game. Angles are in radians, except for the `fov` of the 3D camera, which is in degrees.
