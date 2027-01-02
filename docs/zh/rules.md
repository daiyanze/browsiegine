# 规则和画面

屏幕有的一秒刷新 60 次，有的 144 次，还会偶尔卡一下。如果规则跟着画面走，同一个跳跃在不同电脑上就会跳得不一样高。所以把两者分开：规则按固定的步长走，画面想画多快就画多快。

## Loop

<!-- given: declare const sim: { step(i: unknown): void }; declare function read(): unknown; declare function draw(between: number, dt: number): void; -->
```ts
import { Loop } from 'syndroo';

const loop = new Loop((dt) => {
  loop.steps(dt, () => { sim.step(read()); });   // 规则，每秒 60 步
  draw(loop.between, dt);                         // 画面，在最后两步之间
});
loop.start();
```

`dt` 是离上一帧过了多少秒，最多 0.1，所以切到别的标签页再回来，游戏不会猛跳一大步。`new Loop(frame, 30)` 可以改成每秒 30 步。

| 方法 | 什么时候用 |
|---|---|
| `start`、`stop` | 开始和停下 |
| `steps(dt, step)` | 该走几步就走几步。传 `dt / 2` 就是慢动作，不调用就是暂停 |
| `between` | 画面处在最后两步之间的哪里，0 到 1 |
| `rest` | 暂停结束时调用，暂停的时间不算 |
| `reset` | 新开一局时调用，不留上一局的零头 |
| `due(moves)` | 这一帧要不要重画，见[省电](#省电) |

不需要固定步长的游戏可以只用 `dt`，不调用 `steps`。

## 在两步之间补间

下面每秒只走 8 步。粉色的球画在最后一步的位置上，黄色的球画在最后两步之间。

::demo between 上面没有补间，下面有补间

做法是每一步开始时记下旧位置，画的时候取 `旧 + (新 - 旧) * loop.between`。代价是画面比规则晚不到一步，60 步时约 17 毫秒。

## 省电

暂停页后面的画面不动，但每帧照样重画一遍的话，和正在玩一样费电。用 `due` 问一声这一帧要不要画：

<!-- given: import { Loop } from 'syndroo'; declare const sim: { step(i: unknown): void }; declare function read(): unknown; declare function draw(between: number, dt: number): void; declare const playing: boolean; -->
```ts
const loop = new Loop((dt) => {
  if (playing) loop.steps(dt, () => { sim.step(read()); });
  if (loop.due(playing)) draw(loop.between, dt);
});
```

参数是现在有没有东西在动。不动以后它还会说半秒“要画”，窗口变了、玩家按了什么，也再画半秒，所以改窗口大小不会留下空画布。标题后面有演示、联机时别人还在玩，都算在动。

正在玩的时候，费电的是每秒画多少次、每次画多少像素。两样都可以设上限，整个网页一起生效：

```ts
import { picture } from 'syndroo';

picture.fps = 60;      // 每秒最多画 60 次，0 是屏幕能画多少就画多少（默认）
picture.sharp = 1.5;   // 每个 CSS 像素最多 1.5 个画布像素，默认 2
```

- `Loop` 按 `fps` 跳过多余的帧，规则走得一样快。在 120 Hz 的屏幕上，60 就是少画一半，手感也会差一点，所以最好让玩家自己选，见[设置](settings.md#省电的两项)。
- 开着和朋友联机的房间时，`fps` 不起作用，不然每个人看到别人都会晚一点。游戏不用 `Room`、自己连线的，联机时写 `picture.together = true`，结束后改回来。
- `fillWindow` 和 `Stage` 自己会按 `sharp` 来。改了它，窗口会收到一次 `resize`，画布就重新铺一遍。自己定画布大小的，用 `picture.scale()` 代替 `devicePixelRatio`。

手机常常就这样开着放在一边。标题、暂停和结束画面 30 秒没人碰，`Loop` 就降到每秒 12 帧，动画还在动，只是没那么顺；手指、鼠标、键盘或手柄一动就恢复。用 [`Shell`](shell.md) 的不用写什么，没用的自己说现在是不是在等玩家：

<!-- given: import { picture } from 'syndroo'; declare const playing: boolean; -->
```ts
picture.calm = !playing;   // 现在只是在等玩家，例如标题后面
picture.doze = 60;         // 多少秒没人碰才降，默认 30；0 是从不，例如标题画面是一段影片
```

- 正在玩的时候不会降，和朋友联机时也不会。
- 每帧的 `dt` 变长，规则和按时间走的动画还是一样快。按帧数走的动画会变慢，请改成按 `dt` 走。
- 只管 `Loop`。自己调用 `requestAnimationFrame` 的，看 `picture.dozing` 是不是真，自己少画。CSS 动画不受影响。

## 画不动时降低清晰度

弱一点的手机，或者发热以后的手机，可能来不及画完所有像素。宁可糊一点，也不要卡。写一行，2D 游戏就会自己调：

```ts
import { autoSharp } from 'syndroo';

autoSharp();
```

::demo sharp 按住画面，假装每个像素都很费时间。数字是现在的清晰度，过两秒会降，松开后会慢慢升回来

- 连续两秒达不到每秒约 48 帧，就降一级，每边少两成像素。最低到一半，并且每个 CSS 像素至少留 0.75 个画布像素，字还能看清。
- 顺畅了 8 秒，就试着升一级。升了又慢就退回去，下次隔两倍的时间再试，最多隔 5 分钟，所以不会忽清忽糊。
- 降了也没变快，就恢复原样。手机的省电模式只给每秒 30 帧，或者慢在规则上，都是这样。试的那两三秒画面会糊一下，之后至少 30 秒不再试。
- 它靠 `start` 过的 `Loop` 看快慢，靠 `resize` 事件让画布换大小，所以画布要在 `resize` 里用 `fillWindow` 或 `picture.scale()` 重新定大小。默认不开，`autoSharp(false)` 关掉。
- `picture.eased` 是现在留下的比例，1 是没有降。
- 网页里有 `Stage` 时它不起作用。3D 用 [`stage.ease`](solid.md)，规则一样，而且盖在上面的字不会变糊。

声音不用管：`Synth`、`Clips` 和 `Stereo` 安静 20 秒后自己关掉声卡，下一个声音再打开。切到别的标签页或应用时不等这 20 秒，正在响的最多再响一秒。[麦克风和摄像头](sense.md#切走的时候)也会先关上，回来再开。

## 一条约定

引擎不强迫你遵守，但守住它，存档、重放和[联机](lan.md)都会容易很多：

- 规则只读输入和状态，不看时钟、画面和窗口大小。
- 规则里不用 `Math.random`，用[带种子的 Rng](save.md)。
- 状态是纯数据，能直接 `JSON.stringify`。
- “按住了多久”由规则按步数数，输入只回答“现在按着没有”。

这样，同样的种子加同样的操作，每次都得到同样的一局。

[粒子和特效](draw.md#bits)用的是 `Math.random`，所以规则不能去读它们。

## 坐标

| 世界 | x | y | z |
|---|---|---|---|
| 平面游戏、网页地图 | 向右 | 向下 | |
| 斜看的场地和球 | 向右 | 向镜头 | 向上 |
| 格子地图和 3D | 向右 | 向上 | 向镜头 |

一个单位多大由游戏决定。角度都用弧度，只有 3D 镜头的 `fov` 用度。
