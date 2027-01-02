# Rooms nearby

Lists who has a room open on the same Wi-Fi, so that players choose one and need not ask for its code. `Beacon` lets others see your room, and `Nearby` gives the list.

**A web page cannot find the devices around it.** So both need an `Around` from the program that the game runs in, on the computer or the phone: a way to tell others on the Wi-Fi something, and to hear what they tell. A game that is only in a browser cannot use this and keeps to the [code](lan.md#opening-and-joining-a-room).

::demo nearby On the left is a room, on the right somebody who looks. Lock it, let people in or change the host on the left, and the list on the right follows

## Be seen

Every device makes one as soon as it has a room, also those who joined. Only that of the host says anything, so a change of host needs nothing from you.

<!-- given: import type { About, Around } from 'syndroo/lan'; declare const around: Around, about: About; -->
```ts
import { Beacon, Room } from 'syndroo/lan';

const room = await Room.open(about);
const beacon = new Beacon(room, around, { data: { map: 'moon' } });

beacon.data = { map: 'sea' };      // another map, and the lists of the others follow
```

| | What it does |
|---|---|
| `name` | What the room is called in the list. Without it, the name of the host |
| `data` | What else the list is to show, such as the map. Plain data, at most 500 bytes as JSON; more throws an error. Put a new one in its place, as a change inside it is not noticed |
| `hidden` | `true` takes the room out of the list for now, and `false` puts it back. Good for a switch between “public” and “only with the code” |
| `close()` | Others do not see the room any more, and it goes on. It closes by itself when the room is over |

- How many are in it, full, locked, another code and another host: all of that is kept up to date by itself.
- After a change of host, the `name` and `data` of the new one's device are shown.
- The code is told as well, and everybody on the same Wi-Fi can see it. If only those who know the code are to come in, do not make a `Beacon`.
- A [server](server.md) can have one too: import `Beacon` from `syndroo/server`, give it the `ServerRoom`, and a `name`.

## The list

<!-- given: import { Room } from 'syndroo/lan'; import type { About, Around, Found } from 'syndroo/lan'; declare const around: Around, about: About, draw: (rooms: readonly Found[]) => void, enter: (room: Room) => void; -->
```ts
import { Nearby } from 'syndroo/lan';

const nearby = new Nearby(around, about);      // it uses game and version
nearby.on('change', draw);                     // the list changed, or nearby.no did
draw(nearby.rooms);                            // empty at first, mostly for less than a second

async function choose(id: string) {
  const found = nearby.rooms.find((r) => r.id === id);
  if (!found || found.no) return;
  const room = await Room.join(found.code, about);   // as with a typed code, and it may throw a LanError too
  nearby.close();
  enter(room);
}
```

| A room in the list | What it is |
|---|---|
| `id` | Tells rooms apart. It stays when the host or the code changes, and is the same as `room.id` |
| `code` | For `Room.join` |
| `name`, `people`, `seats` | The name, how many are in it, and how many can be |
| `no` | Why one cannot come in now: `full`, `closed` when it has begun, `version` for another version, or `''` if one can |
| `playing` | Whether a match is on. With `''` in `no`, one can still come in (`late` in the rules) |
| `served` | Whether it is on a [server](server.md), so that it stays when everybody has left |
| `data` | What the `Beacon` of the host has, or `null` |

`nearby.no` says why none can be seen: `blocked` if the player or the system does not allow the local network, `offline` without a network, or `''` if all is well or the program around the game cannot tell. `nearby.searching` is true for the first 3 seconds, while an empty list does not mean that there are no rooms. A change of either runs `change` as well.

What to show while the list is empty, in this order:

<!-- given: import type { Nearby } from 'syndroo/lan'; declare const nearby: Nearby, show: (text: string) => void; -->
```ts
if (nearby.no === 'blocked') show('Please allow the local network');
else if (nearby.no === 'offline') show('No network');
else if (nearby.searching) show('Looking for rooms nearby');
else show('No rooms nearby. Open one, or type a code');
```

- Rooms that are full, have begun or have another version are in the list too, so that you can say why. Leave them out by `no` if you like. Rooms of other games never show up.
- Each room keeps its place and new ones come last, so the line that a gamepad has chosen does not jump. Remember the chosen `id`, not the number of the line.
- When the host leaves and another one follows, the room may be gone from the list for some seconds. It comes back with the same `id`, in the same place.
- **Check `data` before you use it, and show names with `textContent`.** Anybody on the network can send anything, and can pretend to be another room.
- `close()` it when nobody looks any more, or it goes on listening.
- **Keep the field for the code.** The Wi-Fi of a hotel or school often keeps devices from seeing each other, and the player may not have let the app use the local network.

## What the program around it brings

One of two ways. **All platforms have to use the same one**: a device that broadcasts and one with Bonjour do not see each other.

### The system keeps the notice: write an `Around`

Bonjour from Apple and `NsdManager` on Android follow the same standard (DNS-SD), and this is the way for them. Choose it if phones and computers are to see each other.

```ts
interface Around {
  show(text: string | null): void;
  look(fn: (from: string, text: string | null) => void, state?: (no: '' | 'blocked' | 'offline') => void): () => void;
}
```

| | What it has to do |
|---|---|
| `show(text)` | Lets everybody on the same network see this text in place of the one before. `null` takes it down |
| `look(fn)` | Calls `fn(from, text)` when a text of somebody else shows up or changes, and `fn(from, null)` when it is taken down or the device is gone. Also tells what is already there. Returns what stops it |
| `state` | May be ignored. Call `state('blocked')` or `state('offline')` when you know that it cannot work, and `state('')` when it does again |
| `from` | Any name that tells one text from another. With Bonjour, the name of the service |

- A text has at most 1000 bytes of UTF-8 (`LONGEST`). Hand it on as it is; there is no need to understand it.
- It has to be cut up for the TXT record of Bonjour: each entry has at most 255 bytes with its key. Do not cut within a character, or put the bytes together again before you decode them.
- Do not tell a device its own text, nor one under a name it had before.
- A changed text may go up under another name: put up the new one first, then take down the old one. Older Android cannot read changes of a service that keeps its name, so there it is the only way. `Nearby` goes by the `id` of the room. While both are up it takes the one written later, whichever came first, so the room does not blink or show up twice.
- When the page is closed or loaded anew, the program has to take the text down itself. The page may not get to it.
- `show` and `look` do not wait, and must not throw.

### Only messages to everybody: write a `Cast` for `aroundCast`

UDP multicast, for instance. The engine says things again, copes with what gets lost, and knows when somebody is gone.

```ts
interface Cast {
  send(text: string): void;                       // to everybody on the network who listens
  // all that comes in, the own ones too if you like. state is that of an Around, and may be ignored
  on(fn: (text: string) => void, state?: (no: '' | 'blocked' | 'offline') => void): () => void;
}
```

In Node or Electron on a computer:

<!-- given: declare const addresses: string[]; declare function createSocket(o: { type: 'udp4'; reuseAddr: boolean }): { on(e: 'message', fn: (d: { toString(): string }) => void): void; on(e: 'error', fn: () => void): void; bind(port: number, fn: () => void): void; addMembership(g: string, at: string): void; setMulticastInterface(at: string): void; setMulticastTTL(n: number): void; send(t: string, port: number, to: string, fn: () => void): void }; -->
```ts
import { aroundCast } from 'syndroo/lan';         // on a server, from syndroo/server

const GROUP = '239.255.47.13', PORT = 47129;      // take your own
const ears = new Set<(text: string) => void>();

// One for each network card. addresses are the own ones in the local network, from networkInterfaces() of node:os
const sockets = addresses.map((address) => {
  const socket = createSocket({ type: 'udp4', reuseAddr: true });   // from node:dgram
  socket.on('message', (d) => { for (const fn of [...ears]) fn(d.toString()); });
  socket.on('error', () => {});
  socket.bind(PORT, () => { socket.addMembership(GROUP, address); socket.setMulticastInterface(address); socket.setMulticastTTL(1); });
  return socket;
});

const around = aroundCast({
  send: (text) => { for (const s of sockets) s.send(text, PORT, GROUP, () => {}); },
  on: (fn) => { ears.add(fn); return () => ears.delete(fn); },
});
```

Every message is then one line of text: `syndroo1 <who> <what>`.

| What | Meaning |
|---|---|
| `is <text>` | This is what I show. Said three times at once when it is new, and every 2 seconds after that |
| `off` | I have taken it down |
| `who` | I begin to look, so say what you show. Answered within 0.2 seconds |

A device that has said nothing for 9 seconds is gone.

- Computers often have several network cards (cable, virtual machines, VPN), and the system often picks the wrong one. So send on each. Getting the same message several times does no harm.
- On another network the addresses are different. Close the old sockets and make new ones.
- On Android, hearing multicast takes a `MulticastLock` (permission `CHANGE_WIFI_MULTICAST_STATE`). Let go of it when nobody looks, as it uses power.
- The firewall of Windows asks the player the first time. Without a yes nothing comes in.

### Permissions on phones

- **On an iPhone, broadcast and multicast need an entitlement that Apple has to grant** (`com.apple.developer.networking.multicast`). Looking for your own service with Bonjour does not. `Info.plist` needs `NSBonjourServices` and `NSLocalNetworkUsageDescription`. See [what Apple says](https://developer.apple.com/documentation/technotes/tn3179-understanding-local-network-privacy).
- On Android, once the `targetSdk` of the app is 37, the player has to allow `ACCESS_LOCAL_NETWORK` for either way. See [what Android says](https://developer.android.com/privacy-and-security/local-network-permission).

## What is in the text

`Beacon` writes JSON that `Nearby` reads. You will rarely need to know.

| Name | What it is |
|---|---|
| `g`, `v` | Game and version, from `About` |
| `i`, `t` | The `id` of the room; how many times the host has changed. Of two texts for one room, the higher one counts |
| `s` | When it was written, in milliseconds. With the same `t`, the higher one counts |
| `c`, `n` | The code; the name |
| `p`, `m` | How many are in it; how many can be |
| `l` | `1` when it is locked |
| `r`, `b` | `1` while a match is on; `1` when it is on a server |
| `d` | `data` |

## Try it

While you work on a game, `aroundTabs()` goes with `meetTabs()` and works between tabs of one browser.

A game with a room of its own can give it to `Beacon` too, once it has what `ShownRoom` asks for.

The automatic tests use a made-up network that loses messages, and real rooms in tabs of Chrome. Real Wi-Fi, phones, and the ways with Bonjour and on Android have not been tried yet.
