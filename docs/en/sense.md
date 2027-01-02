# Sensors, microphone and camera

Tilting a phone, shouting at it and waving at its camera can all be part of a game. `Motion` reads how the device is held and moved, `Mic` hears how loud and how high a sound is, and `Webcam` gives the picture and tells where something moves.

All three work the same way. Call `open` inside a press, and the browser asks the player. Call `shut` when you are done. Sound and pictures are only used on this device. The engine neither keeps nor sends them.

<!-- given: declare const button: HTMLButtonElement; declare function useKeys(): void; -->
```ts
import { Motion, SenseError } from 'syndroo';

const motion = new Motion();
button.onclick = async () => {
  try { await motion.open(); }
  catch (e) { if (e instanceof SenseError) useKeys(); }   // play some other way without it
};
```

The `why` of a `SenseError` tells why it stays closed. Some players will not have it or not allow it, so leave them a way to play without.

| `why` | Meaning |
|---|---|
| `denied` | The player, the browser, the system or the page around the game does not allow it |
| `none` | The device has none. Most computers have no motion sensors |
| `busy` | It has one that cannot be used now, perhaps because another program has it |
| `unsupported` | The browser cannot do it, or the page was not opened over https |

## Motion

The gyroscope, the accelerometer and the compass. Whichever way the phone is turned, the engine works it out: x is always to the right of the screen and y always down.

::demo tilt on a phone, press the button, tilt to roll the ball and shake to change its colour; on a computer, use the arrow keys

<!-- given: import { Motion } from 'syndroo'; declare const motion: Motion, me: { x: number; y: number }, view: { yaw: number; pitch: number }; declare function reload(): void; -->
```ts
motion.level();                            // when a round begins: held like this is level

function step(): void {
  me.x += motion.tilt.x * 5;               // like the stick of a gamepad, 0 to 1 long, down is positive
  me.y += motion.tilt.y * 5;
}
function frame(): void {
  const [right, down] = motion.turned();   // degrees turned since the last time, to aim with
  view.yaw += right;
  view.pitch += down;
  if (motion.shaken()) reload();           // whether it was shaken since the last time
}
```

| Name | What it gives |
|---|---|
| `tilt` | How far it leans away from level, `{ x, y }` |
| `level()` | Makes how it is held now level. `open` does so once by itself |
| `full` | How many degrees are all the way, 25 unless you say so in `new Motion(35)`. Can be changed at any time |
| `turned()` | How many degrees it was turned, `[right, down]`. Works held flat and held upright |
| `shaken()` | Whether it was shaken |
| `point` | Where the upper edge of the phone points, in degrees from where it pointed at `level`, `{ x, y }`, with right and down positive |
| `swung()` | The swing since the last time, or `null`, see below |
| `push` | How hard it is pushed now, in m/s² without gravity, `{ x, y, z }`, with z towards the player |
| `heading` | Where the player faces, 0 to 360 degrees clockwise from north, or `null` without a compass |

- Call `level` at the start of every round, so that one can play sitting or lying down.
- Lock the orientation of the screen in games that are tilted, or the picture turns round when the player leans too far. A page cannot do so on an iPhone. Ask the player to turn on the orientation lock of the system.
- A compass is often wrong indoors. Do not build a game on it alone.
- Cheap phones without a gyroscope have `tilt` too, only a little later, but `turned` stays 0.

### Swings

Use `swung` when the phone is a racket, a sword or a wand. It looks at how fast the upper edge sweeps along and how fast the hand moves, so any grip will do, and lifting the whole hand counts too.

<!-- given: import { Motion } from 'syndroo'; declare const motion: Motion, ball: { at(ago: number): number }; declare function hit(power: number): void; -->
```ts
function frame(): void {
  const s = motion.swung();                // { x, y, speed, ago }
  if (s && s.x > 0.7 && ball.at(s.ago) < 1) hit(s.speed / 1000);
}
```

- `x` and `y` tell which way it went, with a length of 1, right and down positive. Left and right are seen from where the upper edge pointed at `level`, so ask the player to point at the screen and press a button, and call `level` there.
- `speed` is how many degrees a second it swept along at its fastest, with the way of the hand counted in: about 400 for a flick of the wrist, 1000 and more for a hard swing. Anything below `brisk`, 250 unless you change it, does not count. A wrist is slower up and down, so about two thirds of it are enough there.
- How fast a swing was is only known once it slows down, so it always comes a little late. `ago` tells how many milliseconds ago its fastest moment was. Judge a hit by where the ball was then.
- Drawing back can count as a swing the other way. Do not punish swings that hit nothing, and it does no harm. Going slowly back right after a swing does not count.
- `point` drifts slowly, so let the player `level` it again now and then. While the phone points straight up, its left and right mean nothing.
- Phones without a gyroscope have neither `point` nor `swung`.

To swing the phone and see the game on a computer, see [a phone as the controller](remote.md).

## Mic

Shout to jump higher, blow out a candle, sing to steer up and down. To let players talk with each other, use [`Voice`](lan.md#talking).

::demo mic make a sound to lift the balloon, or hum to draw notes; without a microphone, hold the picture

<!-- given: declare const button: HTMLButtonElement, me: { vy: number; y: number }; -->
```ts
import { Mic } from 'syndroo';

const mic = new Mic(() => { /* it was pulled out */ });
button.onclick = () => mic.open().catch(() => {});

function frame(): void {
  if (mic.level > 0.6) me.vy = 9;          // 0 is a silent room, talking about 0.5, a shout close to 1
  const hz = mic.pitch();                  // the note that is sung, or null
  if (hz) me.y = Math.log2(hz / 110);      // one more for every octave
}
```

- Every microphone and every room is different, so the numbers are rough. Let the player shout once and set your threshold by that.
- `pitch` looks for notes from 70 to 1000 Hz, which covers singing and humming. Ask once for every picture.
- The sound of the game itself is taken out as far as possible, but a loud phone may still hear itself.
- `mics()` lists all microphones and `open(id)` changes to one of them. `stream` is the raw sound, which you can hand to a `MediaRecorder`.
- An iPhone may turn down the other sounds of the game while the microphone is open.

## Webcam

It puts the player into the game and tells which part of the picture moves. It is not called `Camera`, because that is the [view onto the world of a game](draw.md).

::demo webcam open the camera and wave to pop the bubbles; without one, use the mouse or a finger

<!-- given: declare const button: HTMLButtonElement, g: CanvasRenderingContext2D; declare function pop(): void; -->
```ts
import { Webcam } from 'syndroo';

const cam = new Webcam(() => { /* it was pulled out */ });
button.onclick = () => cam.open().catch(() => {});

function frame(): void {
  cam.look(innerWidth / innerHeight);              // once for every picture, with the shape it is drawn in
  cam.draw(g, 0, 0, innerWidth, innerHeight);      // fills the place, the rest is cut off
  if (cam.stir(0.4, 0.1, 0.2, 0.2) > 0.3) pop();   // more than three tenths of this part move
  const hand = cam.where();                        // the middle of what moves, or null
}
```

- Places go from 0 to 1 from the upper left, as the player sees the picture. The mirror is taken care of.
- `open({ back: true })` takes the camera on the back of a phone, which is not mirrored. You can set `mirrored` yourself.
- `cams()` lists all cameras and `open({ id })` changes to one of them.
- It knows where something moves, but not whether that is a hand or a face. To find those, give `video` to another library such as MediaPipe. The engine leaves them out because they weigh several MB.
- As a texture in 3D: `new VideoTexture(cam.video)`, which comes from three.js.

## Out of sight

When the player goes to another tab or app, or locks the phone, `Mic` and `Webcam` close the microphone and the camera, and the sign for them goes out. They open again when the player is back, with nothing for you to write. Browsers stop the motion sensors themselves, and what `level` has set stays.

- Meanwhile `live` is false and `level` is 0. After coming back it takes a moment until it is true again, so do not ask for another press as soon as it is false.
- If one cannot be had again, for example because another program has it, the function that you gave to the constructor runs, as when it is pulled out.
- `mic.stream` is a new one each time. While you record, or if another library has it, set `mic.stays = true` and it stays open out of sight. `Webcam` has `stays` too.
- A player who allowed it only once may be asked again after a long time away.
- [`Voice`](lan.md#talking), for talking with friends, does not close: the talk goes on.

## Limits of browsers

- The page has to be opened over https. `localhost` is an exception.
- A game in a frame on somebody else's site needs `allow="microphone; camera; accelerometer; gyroscope; magnetometer"` on the frame. The first versions of iOS 26 told such frames nothing about motion even when allowed. That has been fixed, so ask the player to update, or to open the game on its own.
- An iPhone may ask again every time the page is opened. After a no, pressing the button again may not ask once more. Tell the player to open the page or Safari again.
- Safari has neither the light sensor nor the proximity sensor, and in Chrome they do not work by default, so the engine leaves both out.

The automatic checks only run in Chrome, with made-up sensors, a made-up microphone and a made-up camera. Tilting, shaking, swings, the microphone and the camera were tried on one real iPhone. A real Android phone has not been tried yet.
