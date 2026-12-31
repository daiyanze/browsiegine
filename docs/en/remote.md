# A phone as the controller

A computer or television shows the game, and a phone in the hand is swung, tilted and pressed. The computer makes a `Remotes`, the phone opens the same page and makes a `Handset`, and scanning a code connects them. Both come from `syndroo/lan`. They connect directly, as in [LAN play](lan.md), and find each other with the same service.

For a whole example see [examples/swing](https://github.com/daiyanze/syndroo/tree/main/examples/swing), tennis with a phone as the racket. It shows how many milliseconds late each swing was, and can test how well it tells their directions.

## On the big screen

```ts
import { meet, qr, Remotes } from 'syndroo/lan';

const about = { game: 'mygame', version: 1, meet: meet('https://meet.example.com') };

const remotes = await Remotes.open({ ...about, most: 2 });     // how many phones, 4 unless you say so
const cells = qr(`${location.href}#${remotes.code}`);          // draw it for the phone, with four white cells around it

remotes.on('come', (r) => console.log(`phone ${r.id} is here`));
remotes.on('away', (r) => console.log(r.away ? 'pause' : 'go on'));

function step(): void {
  for (const r of remotes.all) {
    const s = r.swung();                   // a swing, or null
    if (s) console.log(s.x, s.y, s.speed, s.ago);
    if (r.hit('serve')) console.log('serve');
    r.flush();                             // at the end of every step
  }
}
```

Every phone is a `Remote`, which is read much like a [gamepad](controls.md#pad):

| Name | What it gives |
|---|---|
| `id`, `name` | Which one it is, from 0, and what the phone calls itself |
| `tilt`, `point`, `swung()`, `shaken()` | The same as in [`Motion`](sense.md#motion) |
| `down(b)`, `hit(b)`, `flush()` | Whether a button is held, and whether it was just pressed. Call `flush` at the end of every step |
| `away` | The phone is locked, shows something else or is out of reach. Nothing counts as held then, and its place is kept |
| `ping` | There and back, in milliseconds |
| `rumble(seconds)`, `say(data)` | Shakes the phone; sends it something of the game's own, such as a sound to play |

A game for one player that has `Controls` only has to plug it in. Its rules stay as they are:

<!-- given: import type { Remote } from 'syndroo/lan'; declare const remote: Remote | null; -->
```ts
import { Controls } from 'syndroo';

const controls = new Controls({ jump: { keys: ['Space'], pad: ['south'] } }, {
  on: () => true,
  more: { move: () => remote?.tilt ?? null, acts: () => remote?.take() ?? [] },
});
```

Do not call `remote.flush` then, because `take` does that too.

## On the phone

```html
<button id="start">Start</button>
<button id="level">Point at the screen, then press</button>
<button data-b="serve">Serve</button>
```

<!-- given: import { meet } from 'syndroo/lan'; const about = { game: 'mygame', version: 1, meet: meet('https://meet.example.com') }; -->
```ts
import { Motion } from 'syndroo';
import { Handset } from 'syndroo/lan';

const motion = new Motion();
document.querySelector<HTMLElement>('#start')!.onclick = async () => {
  await motion.open();                     // first of all: an iPhone only asks the player in a press
  const handset = await Handset.join(location.hash.slice(1), { ...about, motion });
  handset.buttons(document.body);          // everything with data-b becomes a button
  handset.on('said', (data) => console.log(data));
  handset.on('ended', (how) => console.log(how));
};
document.querySelector<HTMLElement>('#level')!.onclick = () => motion.level();
```

- `motion.open` throws a `SenseError` when it fails, and `join` a `LanError`. Without sensors you can leave `motion` out, and the phone only has its buttons.
- Once the `Handset` has it, it reads `motion.swung` and `shaken` on the phone. Do not read them yourself as well.
- For buttons that you draw yourself there is `handset.press(name, down)`.
- `leave()` disconnects and gives the place free at once.

## Together with LAN play

A phone is no player of a room: it takes no seat in a `Room` and never becomes its host. One computer can play with others in a room and have its own phones at the same time, each under a code of its own.

## Locked, away and disconnected

- Once connected, the phone keeps itself from locking, where the browser lets it.
- While the phone is locked or shows another app, browsers give no sensor data. On the big screen `away` becomes true, so pause the game. Back on the page it goes on by itself, without asking again.
- After a break both sides come back by themselves. The place is kept for 60 seconds unless `back` says otherwise. A phone that loads its page anew gets its old place too, but the player has to press the button for the sensors again.
- When the page of the big screen is loaded anew, the code stays the same and the phones find it.
- After `lock()` no new phones come in, but the old ones may come back. `remove(remote)` sends a phone away.

## How late it is

- The phone sends whatever it feels at once. When a packet or two get lost, no swing and no press gets lost with them.
- The `ago` of a swing has the way to the screen in it, and the clocks of the two devices need not agree. Use it to look up where the ball was at that moment, and nobody will say “but I hit it”.
- For what follows the phone on the screen use `point` or `tilt`. They do not wait for a swing to end.
- Televisions often show the picture late. Ask the player to turn on the game mode of the television.

## Limits

- The page on the phone has to be opened over https, or there are no sensors, except on `localhost`.
- Both have to be on the same Wi-Fi. If they cannot connect, see [LAN play](lan.md#when-it-does-not-connect).
- Pages on an iPhone cannot shake it. For a sound, use `say` and let the phone play it.

The automatic checks run in Chrome only, with made up sensors. For real, only one iPhone (Safari) with Chrome on a Mac was tried, on a real Wi-Fi. No Android phone has been tried yet.
