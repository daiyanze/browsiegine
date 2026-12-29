# browsiegine

自研的网页游戏引擎，用 TypeScript 写。引擎管主循环、操作、声音、存档、镜头、粒子、角色图、3D 画面和网页地图；规则、数值、电脑玩家和每款游戏自己的画法由游戏写。

## 在游戏里用

`package.json` 里写明用哪一次提交，换版本就是改 `#` 后面的提交号：

```json
"dependencies": { "browsiegine": "git+https://github.com/daiyanze/browsiegine.git#<提交号>" }
```

```ts
import { Loop, Keys } from 'browsiegine';        // 2D 和通用部分
import { Stage, Shapes } from 'browsiegine/solid'; // 3D，单独引入，2D 游戏不会带上它
import { findModels, make } from 'browsiegine/workshop'; // AI 工坊，也是单独引入
import { Room, Match } from 'browsiegine/lan';     // 局域网联机，单独引入，单机游戏不会带上它
```

拿到的是 TypeScript 源码，由游戏自己的打包工具（esbuild）一起打包。

想边改引擎边试游戏：在游戏的目录里运行 `npm link ../browsiegine`，改完引擎重新构建游戏就生效；试完运行 `npm install` 换回写明的版本。

## 改引擎

```bash
npm install
npm test        # 类型检查、各部分的单独检查、样例能玩能复原、文档里的代码和例子都对
```

- `src/` 不能引用外面的任何文件，也不能提到某一款游戏；只有 `src/solid/` 能引用 three.js。`test/engine.mjs` 和 `test/hop.mjs` 会检查。
- 至少两款游戏真的要用的东西才放进来。每个文件只做一件事。例外是 `src/lan/`：联机是引擎对外的功能，先做好接口，游戏再一款一款接上。
- 改完推送后，游戏再换到新的提交号，换之前不受影响，随时能退回去。
- `examples/hop/` 是只用引擎做的小样例“在网页上跳平台”。`npm run hop` 生成 `examples/hop/out/index.html`，打开就能玩。
- `examples/level/` 是 AI 工坊的样例“让 AI 做一关”。`npm run level` 生成 `examples/level/out/index.html`，从硬盘直接打开就能用。`test/workshop.mjs` 用假的接口测试，不会真的去问 AI。
- `test/lan.mjs` 会用两个标签页真的玩一局；在 `services/meet` 里装过依赖的话，也用真的配对服务再玩一局。
- `test/hop.mjs`、`test/workshop.mjs`、`test/docs.mjs` 和 `test/lan.mjs` 要用 Playwright 和 Chrome，路径写在文件开头。

## 文档

https://daiyanze.github.io/browsiegine/ ，中文和英文，每个部分都有能直接运行的例子和源码。

- 正文在 `docs/zh` 和 `docs/en`，两种语言要一起改，加新页要在 `docs/build.mjs` 开头登记。
- 例子在 `docs/demos`，每个都是完整的小程序，页面上运行的和显示的源码是同一个文件。
- 接口一览由源码里的注释自动生成，不用手写。
- `npm run docs` 生成到 `docs/out`，打开前要起一个静态服务器，例如 `npx esbuild --servedir=docs/out`。
- 文档里的 `ts` 代码会做类型检查。片段里缺的变量写在代码前一行的 `<!-- given: … -->` 里，页面上不显示。
- 合并到 `main` 后由 `.github/workflows/docs.yml` 自动发布。

## 局域网联机

从 `browsiegine/lan` 单独引入。一台设备当房主，同一个 Wi-Fi 下的其他设备直接连到它，游戏数据不经过任何服务器。任何用引擎做的游戏都能用。

| 部分 | 做什么 |
|---|---|
| `Room` | `open` 开房间得到房间码，`join` 用房间码加入。`seats` 是谁在、谁暂时离开、来回多少毫秒；`say` 给所有人或某一个人发消息，`fast` 可以丢但不排队；`lock` 关门，`remove` 请人离开，`leave` 离开 |
| `Match` | 大家玩同一局。规则只在房主上跑，朋友送操作、收状态、晚约 0.1 秒照着画。每一步调用 `step`，画 `state()`；声音和火花这类一次性的事用 `tell`，朋友的画面走到那一刻才触发 |
| `meet`、`meetTabs` | 怎么找到彼此。`meet(网址)` 用 `services/meet` 那个小服务；`meetTabs()` 不用服务，只能在同一个浏览器的几个标签页之间试玩。也能自己写一个 `Meet` |
| `LanError` | 连不上的原因在 `why`：没有这个房间、满了、版本不同、浏览器不允许、不在同一个网络等，由游戏写成文字 |
| `qr` | 把加入链接变成二维码的格子，朋友扫一下就进 |

```ts
const about = { game: 'mygame', version: 1, seats: 4, meet: meet('https://…'), solo: '' };
const room = await Room.open(about);          // 或 Room.join('K7QM', about)
const match = new Match(room, {
  read: () => readKeys(),                     // 每台设备：自己这一步的操作
  step: (inputs) => sim.step(inputs),         // 只在房主上：按座位号给出每个人的操作
  save: () => sim.s,                          // 只在房主上：画面要用的全部状态
  told: (e) => sound.play(e.kind),
  check: (a) => (valid(a) ? a : null),        // 别人发来的操作先检查再用
  hold: (a) => ({ ...a, jump: false }),       // 操作迟到时先沿用上一个，只算一次的动作要去掉
  glide: ['x', 'y'], turn: ['aim'],           // 朋友的画面上，这些数在两次状态之间补间
});
loop.steps(dt, () => match.step());
draw(match.state(loop.between));
```

- 完整的例子见 `examples/duo/`（2 到 4 人抢星星）。`npm run duo` 生成，用 `?meet=tabs` 打开就能在两个标签页之间试。
- 只在局域网里能用：不接任何中转或打洞服务器，公网地址一律丢掉。
- `solo` 写了原因，开房间和加入都会被拒绝。开局以后才变成不能联机的，游戏要先调用 `leave`。
- 状态是纯数据，不能有 `NaN` 和无穷大；数字保留三位小数。列表里的东西带上 `id`，补间才对得上。
- 同一个房间再来一局：先对旧的调用 `end`，每台设备给新的 `Match` 传同一个新的局号（最后一个参数）。
- 一局开始就关门，想让人中途加入写 `late: true`。房主切走或锁屏，浏览器会停掉游戏，朋友那边 `waiting` 变成真；房主离开，这一局就结束。
- 酒店、学校、商场的 Wi-Fi 常常不让设备互相连接，开了 VPN 也可能连不上。Chrome 以后可能会先问玩家是否允许访问本地网络，不允许就是 `blocked`。

## 许可

MIT，见 `LICENSE`。3D 部分用到的 three.js 也是 MIT，打包时要保留它的声明。
