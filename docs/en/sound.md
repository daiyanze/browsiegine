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
- `sound.muted = true` mutes it. To let players set how loud it is, use [Settings](settings.md).
- Call `close` when the game ends but its page stays open.
- After 20 seconds of silence the sound card rests, which saves power. The next sound wakes it: it may come a moment late, but it is not lost. The same goes for `Clips` and `Stereo`. Out of sight it rests at once, but a sound that begins there, such as one that says it is the player's turn, is heard to its end.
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

- The recordings are read at the first `wake`. Until they are there, `play` does nothing. To have them before the game begins, use [Assets](assets.md).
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

## Music

The music behind a game: one track at a time, over and over. When the track changes, one fades out while the next fades in.

::demo music Press calm or chase to begin, and one slowly turns into the other. Both are made on the spot

```ts
import { Music } from 'syndroo';

const music = new Music({
  title: 'title.wav',
  // the first 4 seconds are an opening, heard once; then seconds 4 to 20 go round
  fight: { file: 'fight.wav', from: 4, to: 20 },
}, 0.5);                      // the volume, 0 to 1

addEventListener('pointerdown', () => music.wake());
addEventListener('keydown', () => music.wake());
music.play('title');          // begins with the first press
music.play('fight', 2);       // changes over within 2 seconds
music.stop(3);                // fades out within 3 seconds
```

- To `play` the same track again does not begin it anew, so you may call it for every picture. `now` is the name of the track.
- **It stops by itself while the player looks at another tab**, and then goes on from the same place. For a pause in the game call `music.hold(true)`, and `music.hold(false)` after it.
- `volume` may change at any time and glides there. It has nothing to do with the other sounds. `music.muted = true` mutes it.
- A recording is read when it is first wanted, and the last track goes on until then. If it cannot be read there is no music, and the game goes on. You can also give an `AudioBuffer` that is loaded already.
- WAV is best for what goes round. MP3 has a short silence at both ends that may be heard where they meet; `from` and `to` can leave it out.
- Recordings take much memory once unpacked, about 20 MB for a minute in stereo, so keep them short.
- Call `close` when the game ends but its page stays open.

A track can also be made on the spot, without a file. `secs` is how long a beat takes, and `beat` gives the notes of each one, written as for `Synth`:

```ts
import { Music } from 'syndroo';

const bass = [110, 110, 131, 98];
const music = new Music({
  walk: { secs: 0.5, beat: (n) => [
    ['triangle', bass[n % 4], bass[n % 4], 0.45, 0.4],
    ['hiss', 6000, 3000, 0.05, 0.1, 0.25],   // a quarter of a second later, between two beats
  ] },
  // sound that simply goes on, such as wind or a crowd: connect it, and give back what stops it
  wind: (out) => {
    const o = out.context.createOscillator();
    o.frequency.value = 90;
    o.connect(out);
    o.start();
    return () => o.stop();
  },
});
```

`beat` is asked about half a second ahead. To let the music follow the game, look at the game in there, and add drums when there are many enemies, for example.
