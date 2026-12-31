# 让玩家加 Mod

玩家用自己写的文件改你的游戏：改数值，或者加新的武器、敌人和规则。你只说明游戏开放什么，读文件、检查、隔离运行和报错由引擎做。从 `syndroo/mods` 单独引入，不支持 Mod 的游戏不会带上它。

::demo mods 改右边的代码再点运行。故意写错一处，看它怎么告诉你错在哪里

## 说明开放什么

```ts
import { ModKind, color, group, map, num, run, texts, type ModOf } from 'syndroo/mods';

interface Game { heal(hp: number): void }            // 交给 Mod 的东西，由你定

const STARS = new ModKind({
  call: 'Stars',                                     // Mod 里写 Stars.mod({ ... })
  api: 1,
  parts: {
    drops: map(group(
      { name: texts(20), points: num(-20, 20, true), color: color() },   // 必须写
      { speed: num(20, 400), caught: run<(game: Game) => void>() },      // 可以不写
    ), 8, ['star']),                                 // 最多 8 种，star 是游戏自己的
  },
});
type StarsMod = ModOf<typeof STARS>;                 // 类型自动得出
```

| 形状 | 是什么 |
|---|---|
| `num`、`flag`、`color`、`pick` | 范围内的数字、真假、`#ff4d4d` 这样的颜色、几个里选一个 |
| `text`、`texts` | 一段文字；或者每种语言一段，用 `textIn` 取出来 |
| `list`、`map` | 一列同样的东西；Mod 自己起编号的一组东西 |
| `group` | 固定的几个键，多写的键会报错 |
| `run` | 函数，只有 `.js` 的 Mod 能有 |

每个 Mod 都要写 `api`、`id`、`version` 和 `name`，还可以写 `about` 和 `author`，这些不用你声明。两个数要互相配合这类规则，写在 `check` 里。

## Mod 长什么样

只改数值的可以是 JSON 文件，要加行为就写成脚本：

```js
Stars.mod({
  api: 1,
  id: 'gold-rush',
  version: '1.0.0',
  name: { zh: '淘金', en: 'Gold rush' },
  drops: {
    nugget: { name: '金块', points: 5, color: '#ffcc00', caught(game) { game.heal(1); } },
  },
});
```

## 网页这一边

游戏和 Mod 一起跑在一个隔离的框里，所以网页要把整个游戏的代码交给它。先把游戏打包成一个文件。

<!-- given: declare const box: HTMLElement; declare const input: HTMLInputElement; declare function show(text: string): void; -->
```ts
import { ModFileError, ModFrame, readModFile } from 'syndroo/mods';

const script = await (await fetch('game.js')).text();

input.onchange = async () => {
  try {
    const mod = await readModFile(input.files![0]);
    const frame = new ModFrame(box, {
      script, mods: [mod], html: '<canvas></canvas>',
      data: { lang: 'zh', best: 1200 },
      onSay: (said) => console.log(said),            // 游戏说的话，例如成绩
      onProblem: (p) => {
        show(`${p.mod} ${p.line ?? ''} ${p.at} ${p.text}`);
        if (p.why === 'stuck') frame.stop();
      },
    });
  } catch (e) {
    if (e instanceof ModFileError) show(e.why);      // big、empty 或 kind
  }
};
```

`box` 要有自己的大小，框会填满它。一次可以放几个 Mod，网页上直接写的代码用 `modFile('mod.js', 代码)`。

## 游戏这一边

<!-- given: import { ModKind, group, map, num, run } from 'syndroo/mods'; interface Game { heal(hp: number): void } declare const game: Game; const STARS = new ModKind({ call: 'Stars', api: 1, parts: { drops: map(group({ points: num(0, 9) }, { caught: run<(game: Game) => void>() }), 8) } }); -->
```ts
import { enter } from 'syndroo/mods';

const door = enter<{ lang: string; best: number }>();     // 不在框里时是 null
const mods = door ? door.load(STARS) : [];                // 只有没问题的

for (const mod of mods) for (const [id, drop] of Object.entries(mod.drops ?? {})) {
  door!.run(mod, `drops.${id}.caught`, () => drop.caught?.(game));
}
door?.say({ score: 30 });                                 // 交给网页的 onSay
```

- 调用 Mod 的函数都要经过 `door.run`。函数出错时，网页会收到位置和行号，这个函数不再被调用，游戏继续。
- Mod 有问题时只是不加载它，其他的照常。
- 只给 Mod 一个小对象，不要给整个游戏。它传来的数字用 `within` 限制范围。
- 框里存不了东西，`keep` 关掉就忘。成绩用 `door.say` 交给网页去存。
- 图片、声音和字体不能从网址加载。网页先取好，用 `data` 传 `Blob` 进来。

## 和朋友一起玩 Mod

[局域网联机](lan.md)时，规则只在房主上跑，但每个人的画面和预测也要用到 Mod，所以大家的 Mod 必须完全一样。`SharedMods` 负责把它发给每个人、问过每个人，并在开局前核对。现在只支持 `.json` 的 Mod，脚本不能一起玩。

进了房间就建一个，每台设备都要建：

<!-- given: import type { Room } from 'syndroo/lan'; import type { ModFile, ModKind } from 'syndroo/mods'; declare const room: Room, STARS: ModKind<{}>, picked: ModFile[], start: HTMLButtonElement; declare function ask(names: string, answer: (yes: boolean) => void): void; declare function show(text: string): void; declare function begin(): void; -->
```ts
import { SharedMods, SharedModsError, textIn } from 'syndroo/mods';

const mods = new SharedMods(room, { kind: STARS, alone: ['levels'] });   // levels 这部分只能单机用

if (room.host) {
  try { mods.set(picked); }                          // 房主选好的文件，[] 是不用 Mod
  catch (e) { if (e instanceof SharedModsError) show(e.message); }
}
mods.on('change', () => {
  if (mods.mine === 'asked') {
    ask(mods.list.map((m) => `${textIn(m.name, 'zh')} ${m.version}`).join('、'), (yes) => (yes ? mods.agree() : mods.refuse()));
  }
  for (const s of room.seats) if (mods.of(s.id) === 'no') show(`玩家 ${s.id} 不想用这个 Mod`);
  start.disabled = !room.host || !mods.ready;        // 每个人都有同一份才能开始
});
start.onclick = begin;
```

| `SharedMods` 的属性和方法 | 做什么 |
|---|---|
| `set(files)` | 只有房主能用，而且不能在一局中间换。有问题会抛出 `SharedModsError`，`problems` 里是位置和原因 |
| `list`、`files` | 选了哪些 Mod，问人时用来显示；交给 `ModFrame` 的文件，同意之前是空的 |
| `mine`、`of(id)` | 自己和某个座位的答复：`asked` 还没回答，`yes`，`no`，`bad` 用不了 |
| `agree`、`refuse` | 同意；不同意。不同意的人留在房间里，之后还能改口 |
| `ready` | 在场的人是不是都有同一份。掉线的人不等 |
| `stamp` | 这套 Mod 的指纹，内容一样就一样 |
| `problems` | 自己是 `bad` 时，哪里不对 |

- 中途进来的人也会被问。掉线回来、刷新网页的人，Mod 没变就不会再问一次。
- 开了 `handover` 时，新房主手里已经有同一份，由他继续发给后来的人。
- 有人不同意时，房主可以换一个、用 `set([])` 不用 Mod，或者用 `room.remove(id)` 请他离开。
- `list` 里的文字是别人写的，用 `textContent` 显示。

### 每个人自己先装好

不想由房主发，就给每台设备传 `own`。大家的 Mod 必须一样，不一样的人进来后会马上被请出去，并知道差在哪里。不用问，也不能用 `set`。

<!-- given: import type { Room } from 'syndroo/lan'; import { type ModFile, type ModKind, SharedMods } from 'syndroo/mods'; declare const room: Room, STARS: ModKind<{}>, installed: ModFile[]; declare function show(text: string): void; -->
```ts
const mods = new SharedMods(room, { kind: STARS, own: installed });

const WHY = { missing: '你没有装', extra: '你多装了', version: '版本不同', changed: '内容不同' };
room.on('ended', () => {
  for (const d of mods.differs) show(`${d.name}：${WHY[d.why]} ${d.mine ?? ''} ${d.theirs ?? ''}`);
});
```

比较的是内容。文件名、空格、键的先后和安装的先后都不影响。

### 在框里联机

游戏和 Mod 在隔离的框里，房间留在网页上。网页用 `shareRoom` 把房间借给框里的游戏，游戏用 `sharedRoom` 拿到它，直接交给 `Match`。

<!-- given: import type { Room, Rules } from 'syndroo/lan'; import type { SharedMods, ModKind } from 'syndroo/mods'; type Act = { x: number }; type State = { t: number }; declare const room: Room, mods: SharedMods<ModKind<{}>>, STARS: ModKind<{}>, box: HTMLElement, script: string, rules: Rules<State, Act>; -->
```ts
import { Match } from 'syndroo/lan';
import { enter, ModFrame, sharedRoom, shareRoom } from 'syndroo/mods';

// 网页：大家都 ready 以后，每台设备各开一个框
function begin(round: number) {
  const frame = new ModFrame(box, { script, mods: mods.files, data: { round } });
  shareRoom(frame, room);                            // 框关掉时自动收回
}

// 游戏：在框里
async function play() {
  const door = enter<{ round: number }>()!;
  const [mod] = door.load(STARS);
  const match = new Match<State, Act>(await sharedRoom(door), rules, door.data.round);
}
```

- 框里的游戏只能传送一局的状态和操作，不能踢人、关房间或冒充聊天。
- `sharedRoom` 给的房间有 `me`、`host`、`lead`、`seats`、`round` 和 `on`，换房主和重连照常触发。
- 多绕这一步，来回不到 1 毫秒。
- 有 Mod 的一局不能算进排行榜，也不要发奖励。

## 版本

改了接口，旧的 Mod 不能用了，就把 `api` 加一。旧的还能用时，写上 `since`，例如 `api: 3, since: 2` 收第 2 版和第 3 版。版本不对时，只告诉作者是 Mod 太旧还是游戏太旧。

## 隔离到什么程度

- Mod 读不到你的网页、cookie 和网站的存储，不能发普通的网络请求，不能开新窗口，也不能把框换成别的网页。
- 为了最后这一点，第一次用 `ModFrame` 后，这张网页上其他的框也不能再打开新地址。需要的写进 `frames`，例如 `frames: ['https://www.youtube.com']`。
- 浏览器还没有办法禁止 WebRTC，所以 Mod 仍可能把框里的东西传出去。不要把密钥或玩家的隐私放进 `data`。
- Mod 和游戏在同一个框里，能改游戏，也能假装游戏说话。`onSay` 收到的都要检查，成绩不能用来排名或发奖。
- Mod 写了死循环时，如果浏览器让框单独运行，8 秒后会收到 `stuck`，可以关掉它再开。如果新开的框也马上 `stuck`，就请玩家关掉网页重来。否则整张网页会一起停住，只能关掉网页，Safari 就是这样。
- 游戏自己出错时，Safari 只给 `Script error.` 这一句。Mod 出错时，在哪个浏览器都有说明和行号。
- 你的网站如果设了内容安全策略（CSP），要允许内嵌脚本，不然框里的游戏不会启动。最好也允许 `data:` 脚本，Safari 才说得出 Mod 错在哪里。
