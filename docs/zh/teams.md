# 分队

几个人在同一个房间里，谁跟谁一队，由 `Teams` 管。每个人点一下就能换队，满了进不去；房主可以把人移到另一队、平均分队、随机分队，也可以让大家一队打电脑。它只管谁在哪一队，名单长什么样由游戏决定。

::demo teams 左边是房主，右边是朋友。点一个队就会换过去，两边看到的名单总是一样

## 怎么用

一有房间，每台设备都建一个。队数和每队人数由游戏定，不一定是两队。

<!-- given: import type { Room } from 'syndroo/lan'; declare const room: Room, showTeams: (all: readonly (readonly number[])[], mine: number) => void, buttons: HTMLButtonElement[], mix: HTMLButtonElement; -->
```ts
import { Teams } from 'syndroo/lan';

const teams = new Teams(room, { teams: 2, size: 4 });      // 两队，每队最多 4 人

const draw = () => {
  showTeams(teams.all, teams.mine);                        // 每队有哪些座位号；自己在第几队，从 0 数
  buttons.forEach((b, team) => { b.disabled = teams.full(team) || team === teams.mine; });
  mix.hidden = teams.boss !== room.me;                     // 只有房主能随机分队
};
teams.on('change', draw);
draw();

buttons.forEach((b, team) => { b.onclick = () => teams.join(team); });
mix.onclick = () => teams.shuffle();
```

| 分队的属性和方法 | 做什么 |
|---|---|
| `all`、`of(id)`、`mine` | 每队的座位号；某个人在哪一队；自己在哪一队。没有位置是 -1 |
| `size`、`full(team)` | 每队最多几人；这一队满了没有 |
| `join(team)` | 自己换到这一队。满了、锁上了就返回 `false` |
| `want(team)`、`waits(id)` | 满了也可以先排着：有人走了就补上，那边也有人想过来就两人对换。写自己那一队是不排了；某个人在等哪一队，没有是 -1 |
| `boss` | 谁能用下面这些：房主的座位号。在[服务器](server.md)上没有房主，是座位号最小的玩家 |
| `move(id, team)` | 把一个人移到另一队 |
| `swap(id, by)` | 让不同队的两个人对换，满了也行 |
| `even()`、`shuffle()` | 平均分队，只移动最少的人；随机分队，每队人数一样多 |
| `set({ teams, size, together })` | 改队数、每队人数，或者大家一队。还放得下的人不动 |
| `lock(on)` | 不让换队。后来的人仍然会分到位置 |
| `on('change')` | 名单有变化 |

- 新来的人自动进人最少的那一队，所以什么都不点也能直接开始。
- `join` 返回 `true` 只表示问过房主了。两个人抢最后一个位置时，只有一个人进得去，等 `change` 再画。
- 房主换人、有人掉线重连，名单都还在。
- 每队人数不一样时，`size` 写成列表，例如一个人对四个人：`size: [1, 4]`。
- 两队都满了，用 `want` 排着，等对面有人也想换；房主也可以用 `swap` 直接让两个人对换。

## 开始一局

房主在开局时把名单发出去，这一局就按它来，之后再换队也不影响。

<!-- given: import type { Room, Teams } from 'syndroo/lan'; declare const room: Room, teams: Teams, begin: (sides: readonly (readonly number[])[]) => void; -->
```ts
function start() {                              // 房主按了开始
  teams.lock();                                 // 这一局打完再 lock(false)
  room.say({ begin: teams.all });
  begin(teams.all);
}
room.on('said', (from, data) => { if (from === room.lead && Array.isArray(data?.begin)) begin(data.begin); });
```

空着的位置要不要由电脑补上，也由游戏决定。

## 大家一队打电脑

写上 `together: true`，所有人都在第 0 队，放不下的去下一队。这时不能自己换队。`teams.set({ together: false })` 切回分队，之前选好的队还记得。

## 语音只给队友听

[语音](lan.md#语音)和文字聊天都有频道，换队时一起换就行。

<!-- given: import type { Chat, Teams, Voice } from 'syndroo/lan'; declare const teams: Teams, voice: Voice, chat: Chat; -->
```ts
teams.on('change', () => {
  voice.channel = chat.channel = teams.together ? 'all' : `team ${teams.mine}`;
});
```

频道名是各人自己报的，改过的游戏可以报别队的名字。

## 在服务器上

服务器那边也建一个，从 `syndroo/server` 引入，它来决定谁在哪一队。玩家那边的写法不变。

<!-- given: import type { ServerRoom } from 'syndroo/server'; declare const room: ServerRoom; -->
```ts
import { Teams } from 'syndroo/server';

const teams = new Teams(room, { teams: 2, size: 4 });
```

自动检查用假的房间和一个服务器房间试过换人、断线和抢位置，例子在 Chrome 里点过。真手机和真 Wi-Fi 还没有试过。
