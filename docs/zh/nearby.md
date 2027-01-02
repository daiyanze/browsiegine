# 附近的房间

同一个 Wi-Fi 里谁开着房间，直接列出来给玩家选，不用先问房间码。`Beacon` 让别人看到你的房间，`Nearby` 给出附近房间的列表。

**网页自己发现不了旁边的设备**，所以这两个类要由游戏外面的程序（电脑版、手机 App）提供一个 `Around`，也就是在 Wi-Fi 里告诉别人和听别人说的办法。只放在浏览器里的游戏用不了，照旧用[房间码](lan.md#开房间和加入)。

::demo nearby 左边开着房间，右边在找。点左边的按钮关门、加人、换房主，右边的列表会跟着变

## 让别人看到

一有房间，每台设备都建一个，包括加入的人。只有房主的那个会真的说出去，所以换了房主也不用管。

<!-- given: import type { About, Around } from 'syndroo/lan'; declare const around: Around, about: About; -->
```ts
import { Beacon, Room } from 'syndroo/lan';

const room = await Room.open(about);
const beacon = new Beacon(room, around, { data: { map: 'moon' } });

beacon.data = { map: 'sea' };      // 换了地图，别人的列表也跟着变
```

| | 做什么 |
|---|---|
| `name` | 列表里显示的名字。不写就是房主的名字 |
| `data` | 列表里还想显示的东西，比如地图。纯数据，写成 JSON 最多 500 字节，太大会抛出错误。要换就整个换掉，只改里面的不算 |
| `hidden` | 写 `true` 就先不让别人看到，改回 `false` 又出现。适合做“公开 / 只凭房间码”的开关 |
| `close()` | 不让别人看到了，房间照常开着。房间结束时会自己关 |

- 人数、满了、关门、换房间码、换房主，都会自己更新。
- 换房主以后，显示的是新房主那台写的 `name` 和 `data`。
- 房间码也会一起说出去，同一个 Wi-Fi 里的人都能看到。想只让知道房间码的人进来，就不要建 `Beacon`。
- [服务器](server.md)也能用：从 `syndroo/server` 引入 `Beacon`，把 `ServerRoom` 交给它，再写上 `name`。

## 列出来

<!-- given: import { Room } from 'syndroo/lan'; import type { About, Around, Found } from 'syndroo/lan'; declare const around: Around, about: About, draw: (rooms: readonly Found[]) => void, enter: (room: Room) => void; -->
```ts
import { Nearby } from 'syndroo/lan';

const nearby = new Nearby(around, about);      // 用到 game 和 version
nearby.on('change', draw);                     // 列表变了，或者 nearby.no 变了
draw(nearby.rooms);                            // 刚开始是空的，一般一秒内就有

async function choose(id: string) {
  const found = nearby.rooms.find((r) => r.id === id);
  if (!found || found.no) return;
  const room = await Room.join(found.code, about);   // 和输入房间码一样，也可能抛出 LanError
  nearby.close();
  enter(room);
}
```

| 列表里的一个房间 | 是什么 |
|---|---|
| `id` | 认房间用这个。换了房主、换了房间码也不变，和 `room.id` 是同一个 |
| `code` | 交给 `Room.join` |
| `name`、`people`、`seats` | 名字、现在几个人、最多几个人 |
| `no` | 现在为什么进不去：`full` 满了，`closed` 已经开始，`version` 版本不同，`''` 是能进 |
| `playing` | 是不是正在玩。`no` 是空的、`playing` 是真，就是能中途加入（规则里写了 `late`） |
| `served` | 是不是[服务器](server.md)开的，人走光了房间还在 |
| `data` | 房主的 `Beacon` 写的，没写是 `null` |

`nearby.no` 说明为什么一个都看不到：`blocked` 是玩家或系统不允许访问本地网络，`offline` 是没有网络，`''` 是正常，或者外面的程序说不出来。`nearby.searching` 在开头 3 秒是真，这时列表空着不代表没有房间。它们变化时也触发 `change`。

列表空着时按这个顺序决定显示什么：

<!-- given: import type { Nearby } from 'syndroo/lan'; declare const nearby: Nearby, show: (text: string) => void; -->
```ts
if (nearby.no === 'blocked') show('请允许访问本地网络');
else if (nearby.no === 'offline') show('没有连上网络');
else if (nearby.searching) show('正在找附近的房间');
else show('附近没有房间，可以自己开一个，或者输入房间码');
```

- 满了、已经开始、版本不同的房间也在列表里，好告诉玩家为什么进不去。不想显示就按 `no` 去掉。别的游戏的房间不会出现。
- 每个房间的位置不变，新来的排在最后，所以手柄选中的那一行不会乱跳。记住选中的是 `id`，不要记第几行。
- 房主走了，换人接着当时，这个房间可能会从列表里消失几秒再回来，位置和 `id` 都不变。
- **`data` 先检查再用，名字用 `textContent` 显示。** 同一个网络里的任何人都能发来任何东西，也能冒充别的房间。
- 不找了就 `close()`，不然会一直听着。
- **房间码的输入框要留着。** 酒店、学校的 Wi-Fi 常常不让设备互相看到，玩家也可能没允许 App 访问本地网络。

## 外面的程序要提供什么

两种里选一种。**所有平台要用同一种**，用广播的和用 Bonjour 的互相看不到。

### 系统能替你登出来：直接写 `Around`

苹果的 Bonjour 和安卓的 `NsdManager` 是同一套标准（DNS-SD），适合这一种。手机和电脑要互相看到，选它。

```ts
interface Around {
  show(text: string | null): void;
  look(fn: (from: string, text: string | null) => void, state?: (no: '' | 'blocked' | 'offline') => void): () => void;
}
```

| | 要做到 |
|---|---|
| `show(text)` | 让同一个网络里的人看到这段文字，代替之前那段。`null` 是撤下来 |
| `look(fn)` | 别人的文字出现或变了，就调用 `fn(from, text)`；撤下或设备不见了，调用 `fn(from, null)`。已经在的也要告诉。返回的函数用来停下 |
| `state` | 可以不理它。知道用不了时调用 `state('blocked')` 或 `state('offline')`，好了再调用 `state('')` |
| `from` | 随便一个名字，能分清是哪一条就行。Bonjour 里用服务名 |

- 一段文字最多 1000 字节（UTF-8，`LONGEST`），内容原样送到，不用看懂。
- 放进 Bonjour 的 TXT 记录时要切开：每一条连同键名最多 255 字节，而且不要从一个字的中间切，或者按字节拼回去再解码。
- 自己登的不要告诉自己，换过的旧名字也算。
- 内容变了可以换一个名字登：先登新的，再撤旧的。旧安卓读不到同名服务的变化，只能这样做。`Nearby` 按房间的 `id` 合并，两条都在时用后写的那条，先收到哪一条都一样，房间不会闪一下或出现两次。
- 网页被关掉或重新加载时，外面的程序要自己撤下来，网页那时可能来不及说。
- `show` 和 `look` 不等待，也不要抛出错误。

### 只能群发消息：写 `Cast`，交给 `aroundCast`

例如 UDP 组播。重复发送、丢包、多久没声音算不在了，都由引擎处理。

```ts
interface Cast {
  send(text: string): void;                       // 发给网络里所有在听的人
  // 收到的每一条，自己发的也可以给。state 和 Around 的一样，可以不理它
  on(fn: (text: string) => void, state?: (no: '' | 'blocked' | 'offline') => void): () => void;
}
```

电脑上的 Node 或 Electron 可以这样写：

<!-- given: declare const addresses: string[]; declare function createSocket(o: { type: 'udp4'; reuseAddr: boolean }): { on(e: 'message', fn: (d: { toString(): string }) => void): void; on(e: 'error', fn: () => void): void; bind(port: number, fn: () => void): void; addMembership(g: string, at: string): void; setMulticastInterface(at: string): void; setMulticastTTL(n: number): void; send(t: string, port: number, to: string, fn: () => void): void }; -->
```ts
import { aroundCast } from 'syndroo/lan';         // 服务器上从 syndroo/server 引入

const GROUP = '239.255.47.13', PORT = 47129;      // 换成你自己的
const ears = new Set<(text: string) => void>();

// 每块网卡一个。addresses 是自己在局域网里的地址，从 node:os 的 networkInterfaces() 里取
const sockets = addresses.map((address) => {
  const socket = createSocket({ type: 'udp4', reuseAddr: true });   // 来自 node:dgram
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

这样发出去的每一条都是一行字：`syndroo1 <谁> <什么>`。

| 什么 | 意思 |
|---|---|
| `is <文字>` | 我登着这段文字。有变化时马上说三次，之后每 2 秒说一次 |
| `off` | 我撤下来了 |
| `who` | 我刚开始找，谁登着就说一声。收到的人在 0.2 秒内回答 |

9 秒没听到一台设备的声音，就当它不在了。

- 电脑常有几块网卡（网线、虚拟机、VPN），只用系统选的那一块，常常会选错，所以每块都要发。同一条收到几次没关系。
- 换了网络以后地址会变，要关掉旧的重新建。
- 安卓上收组播要拿 `MulticastLock`（权限 `CHANGE_WIFI_MULTICAST_STATE`），不找了就放掉，它费电。
- Windows 防火墙第一次会问玩家，没允许就收不到。

### 手机上的权限

- **iPhone 上收发广播和组播要先向苹果申请**（`com.apple.developer.networking.multicast`），只用 Bonjour 找自己的服务不用。`Info.plist` 里要写 `NSBonjourServices` 和 `NSLocalNetworkUsageDescription`。见[苹果的说明](https://developer.apple.com/documentation/technotes/tn3179-understanding-local-network-privacy)。
- 安卓 App 的 `targetSdk` 到 37 以后，这两种都要玩家允许 `ACCESS_LOCAL_NETWORK`。见[安卓的说明](https://developer.android.com/privacy-and-security/local-network-permission)。

## 登的是什么

`Beacon` 登的是一段 JSON，`Nearby` 会读，一般不用管。

| 名字 | 内容 |
|---|---|
| `g`、`v` | 游戏和版本，来自 `About` |
| `i`、`t` | 房间的 `id`；换过几次房主，同一个房间有两条时大的算数 |
| `s` | 什么时候写的，毫秒。`t` 一样时大的算数 |
| `c`、`n` | 房间码；名字 |
| `p`、`m` | 现在几个人；最多几个人 |
| `l` | 是 `1` 时关着门 |
| `r`、`b` | 是 `1` 时正在玩；是 `1` 时由服务器开着 |
| `d` | `data` |

## 试一试

开发时用 `aroundTabs()`，和 `meetTabs()` 一样，在同一个浏览器的几个标签页之间就能试。

房间是自己写的游戏，把 `ShownRoom` 里的那几样补上，也能交给 `Beacon`。

自动检查用的是会丢消息的假网络，和 Chrome 标签页里的真房间。真的 Wi-Fi、手机，以及 Bonjour 和安卓的写法都还没有试过。
