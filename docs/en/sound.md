# Sound

Sounds are made on the spot, so there is nothing to download. Each one is a line of numbers.

::demo sound Press one and listen. The source holds all there is to these four sounds

## Synth

```ts
import { Synth } from 'syndroo';

const sound = new Synth({
  //     wave      from Hz  to Hz  seconds  loudness
  jump: ['square', 220, 620, 0.16, 0.08],
  //     two notes, and the last number is how much later the second begins
  coin: [['triangle', 880, 880, 0.08, 0.2], ['triangle', 1320, 1320, 0.22, 0.2, 0.08]],
  //     hiss is rushing air, with everything above that many Hz taken away
  bang: ['hiss', 4000, 120, 0.45, 0.5],
});

addEventListener('pointerdown', () => sound.wake());
sound.play('jump');
sound.play('coin', 0.4);   // less loud, for what others do
```

- **Browsers let sound begin only from a press.** Call `wake` where you handle a click, a touch or a key, as often as you like. Until then `play` does nothing.
- The same sound plays once within 0.045 seconds, so a shot that hits ten enemies does not hurt. The second argument changes that.
- `sound.muted = true` mutes it.
- Call `close` when the game ends but its page stays open.
- After 20 seconds of silence the sound card rests, which saves power. The next sound wakes it: it may come a moment late, but it is not lost. The same goes for `Clips` and `Stereo`.
- The waves are `sine` (round), `triangle` (soft), `square` (like an old console) and `sawtooth` (harsh). A frequency must not be 0.

## Clips

Real sounds such as balls that meet, steps or a door are better recorded than made. `Clips` plays short recordings, and is used like `Synth`.

```ts
import { Clips } from 'syndroo';

const real = new Clips({ hit: 'data:audio/wav;base64,…', rail: ['rail-1.wav', 'rail-2.wav'] });
addEventListener('pointerdown', () => real.wake());
real.play('hit', 0.3);        // a gentle touch
real.play('rail', 1, 0.9);    // a little slower and lower
```

- The recordings are read at the first `wake`. Until they are there, `play` does nothing.
- With several recordings of a sound, one is picked each time. The pitch also differs a little, so that it does not sound repeated.
- The quieter it is, the less of its upper end is left, as with real things.
- Use WAV. MP3 begins with a short silence and comes late.

## Stereo

This is for games in which the player listens for others. Its table looks the same, except that every sound is a list.

::demo stereo Put on headphones, click the picture and drag the yellow dot. Behind the wall on the right it sounds duller

<!-- given: declare const stereo: import('syndroo').Stereo<'step'>; -->
```ts
// name, loudness, side from -1 to 1, behind a wall, pitch
stereo.play('step', 0.7, -0.5, false, 1.1);
```

The game works out how loud something is at a distance and whether a wall is in between. [`clear` of a Grid](grid.md#seeing-and-shooting) can tell about walls. Mute it with `stereo.mute(true)`.

A sound can also be a recording, or several of which one is taken each time: write addresses in place of the list of notes, `data:audio/mpeg;base64,…` too. For a wide world, `hear` says how it gets to the player:

<!-- given: declare const stereo: import('syndroo').Stereo<'cannon'>, metres: number; -->
```ts
// from far away: quieter, duller, and late, as sound does 340 metres in a second
stereo.hear('cannon', { loud: 1 / (1 + metres / 300), side: 0.4, dull: 12000 * Math.exp(-metres / 900) + 300, wait: metres / 340 });
```
