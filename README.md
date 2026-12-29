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
import { Room, Match } from 'browsiegine/lan';     // 局域网联机，单独引入，单机游戏不会带上它
```

拿到的是 TypeScript 源码，由游戏自己的打包工具（esbuild）一起打包。

想边改引擎边试游戏：在游戏的目录里运行 `npm link ../browsiegine`，改完引擎重新构建游戏就生效；试完运行 `npm install` 换回写明的版本。

## 改引擎

```bash
npm install
npm test        # 类型检查、各部分的单独检查、样例在三种网页上能玩、能完全复原
```

- `src/` 不能引用外面的任何文件，也不能提到某一款游戏；只有 `src/solid/` 能引用 three.js。`test/engine.mjs` 和 `test/hop.mjs` 会检查。
- 至少两款游戏真的要用的东西才放进来。每个文件只做一件事。例外是 `src/lan/`：联机是引擎对外的功能，先做好接口，游戏再一款一款接上。
- 改完推送后，游戏再换到新的提交号，换之前不受影响，随时能退回去。
- `examples/hop/` 是只用引擎做的小样例“在网页上跳平台”。`npm run hop` 生成 `examples/hop/out/index.html`，打开就能玩。
- `test/lan.mjs` 会用两个标签页真的玩一局；在 `services/meet` 里装过依赖的话，也用真的配对服务再玩一局。
- `test/hop.mjs` 和 `test/lan.mjs` 要用 Playwright 和 Chrome，路径写在文件开头。

## 通用部分

| 部分 | 做什么 |
|---|---|
| `Loop` | 主循环。`steps` 按固定步长走规则，`between` 给画面补间；不要固定步长的游戏直接用 `dt`。只用 `steps` 时不用给画面函数，比如页面上的小动图 |
| `Keys`、`onPress` | 按键映射成动作，每步读一次，两帧之间按下又松开的也算。`down` 是按着，`hit` 只在按下后的那一步是真。`onPress` 给暂停、静音这类命令用，不管一局有没有在走。用在我们自己的页面上 |
| `Thumbs` | 触屏：左手摇杆落在哪就从哪开始，右手多个按钮，能从一个滑到另一个。画布本身也能当摇杆区，按钮另放。右手没按在按钮上时，`turned` 给转视角用，`aimed` 是第二个摇杆，`landed`、`poked` 是刚落下、轻点一下；`side` 是左手占多宽，随时能改 |
| `Synth` | 一张声音表，现场合成，不用下载。一个声音可以是一个音，也可以是先后几个音，还能是气流声（`hiss`）。游戏结束而页面还开着时调用 `close` |
| `Stereo` | 同样的声音表，每次播放还能说明在左还是右、多远、有没有隔着墙。给要靠耳朵找人的游戏用 |
| `kept`、`keep`、`keptText`、`keepText` | 存档，读不到或坏了就当没有。浏览器不让存时，关页面前还记得。带 `Text` 的存一段原文，比如整局的存档。键名一旦用了就不能改 |
| `Rng`、`hashStr` | 带种子的随机数 |
| `Camera`、`fillWindow` | 平滑跟随、不出边界、震动（`off` 有规律，`jitter` 没规律；系统设了减少动态效果就不震） |
| `Bits` | 粒子、光圈、飘字，能往下掉（`fall`）、越来越慢（`drag`）、边飞边转（`spin`）；`act` 是自带画法的一次性特效，能晚点开始；数量有上限；要分前后几层就各建一个；游戏能加自己的种类 |
| `Figures` | 像素角色图：描边、整体变色、按姿势压扁拉长旋转，做过的图会留着 |
| `words` | 在画布上写带描边的字 |
| `GroundView` | 高处斜看一块平地的镜头，用普通 2D 画布就能画：`at` 算出某点在屏幕哪里、一个单位有多少像素，`back` 从屏幕点找回地面点，`order` 按远近排序。x 向右，y 向镜头，z 向上 |
| `stepBall`、`toss`、`foresee` 等 | 有高度的球：飞、拐弯、弹、滚，碰杆、板和圆环。`toss` 算出几秒后正好到某点的速度，`rollFor` 算地滚球，`foresee` 预先看球会到哪 |
| `Grid` | 一格一格的地面，每格有高度：站得住吗、推出墙外、子弹飞多远、看不看得见、怎么走。格子随时能改，路会自己重算，算完之前沿用旧的，`work(格数)` 每步只算一部分，两台机器结果一样 |

```ts
const loop = new Loop((dt) => {
  loop.steps(dt, () => { sim.step(read()); });   // 规则，每秒 60 步
  draw(loop.between, dt);                         // 画面，在两步之间补间
});
loop.start();
```

规则的约定：只读输入，不看时钟和画面，不用 `Math.random`，状态是纯数据。这样一局能存、能重放、以后能联机。按住多久由规则按步数数，输入只给“按着没有”。

坐标：没有纵深的游戏 x 向右、y 向下。有纵深的平地游戏 x 向右、y 向镜头（越大越近）、z 向上。

## 有纵深的世界（3D）

从 `browsiegine/solid` 单独引入，2D 游戏不会带上它。里面用 three.js 0.188.0（MIT 许可，打包时保留声明），只有这个文件夹能引用它，接口里也不出现它的任何东西，以后能换掉。它只管画，不管规则。浏览器建不出 WebGL 时 `new Stage` 会抛错，游戏要接住并显示一句话。x 向右，z 向镜头，y 向上。

| 部分 | 做什么 |
|---|---|
| `Stage` | 场景、光、雾和镜头。`look` 是某人的眼睛，`lookDown` 是高处斜看、没有透视，随时能换；`under` 从屏幕点找回地面点；`ease` 画得慢时自动降清晰度 |
| `Atlas` | 把很多小图拼在一张大图上，用到它的东西一次画完。间隔 `gap` 用 8、16 或 32，缩小看也清楚。`swap` 换掉其中一张，比如门上的进度 |
| `Shapes` | 不动的东西：方块和面，贴图或纯色，焊成一整块画。只有它投影子，阴影只在它变了以后重算。一个整体会动的东西也能用它：`at` 移动，`glow` 发光，记得关掉 `shade`。`lit: false` 不受光，`hazy: false` 雾遮不住它 |
| `Blocks` | 一大群会动的纯色方块：碎屑、弹道、烟、旗杆。`fading` 让每个各自淡出，`round` 换成球 |
| `Cards` | 一大群平面图：站着的人和旗，躺在地上的圈，永远朝镜头的标志。每张能透明、翻转、倾倒、发白。会透出后面东西的另建一群，写 `hide: false` |
| `Reliefs` | 像素图逐格加厚成立体，例如武器。同一种一次画完；`hold` 是第一人称手里拿的，可以不画手 |
| `Sheet` | 铺在地上的一张大图，例如地面，或者每帧重画的明暗 |

`Blocks`、`Cards`、`Reliefs` 每帧都是先 `begin`，每个东西 `put` 一次，最后 `end`。同一种东西不管多少个都只画一次，所以别为每个人单独建。名字、准星这类字画在上面另一张 2D 画布上。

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

## 把网页变成地图

把任意网页变成一张能碰撞、能打坏、还能完全复原的地图。

| 部分 | 做什么 |
|---|---|
| `PageMap` | 分片扫描网页，把元素变成方块；查附近的方块、推开碰撞、判断视线、找空位；页面变了会重扫 |
| `PageFx` | 对网页的全部改动：打碎元素、敲掉单词、抖动。`rollback` 退回到 `mark` 那一刻，`restore` 全部复原 |
| `Walls` | 斜俯视角用：给元素画出立体的墙，颜色取自元素本身。侧视的游戏不需要 |
| `Input` | 键盘、鼠标、触屏摇杆。游戏期间网页收不到这些操作 |

### 最小用法

```ts
import { Input, PageFx, PageMap, type PageBlock } from 'browsiegine';

const map = new PageMap<PageBlock>({ hp: () => 10, wall: () => 0, dress: (b) => b }, 'mygame');
const fx = new PageFx('mygame');
const input = new Input();
fx.init();
input.attach();
map.observe();
map.startScan();

// 每一帧
if (map.scanning) map.scanStep(4);      // 最多用 4 毫秒
map.resolve(player, 9);                 // 把半径 9 的圆推出方块
input.endFrame();

// 打碎一个方块
map.kill(block);
fx.destroy(block);

// 退出
input.detach();
map.dispose();
fx.restore();
```

每隔零点几秒还要调用 `map.refreshVisible(...)` 和 `map.maybeRescan(performance.now())`，地图才会跟上网页的变化。完整的例子见 `examples/hop/main.ts`。

### 游戏自己决定什么

- 引擎只说元素是什么（`role`）：`picture`、`button`、`field`、`heading`、`ad`、`link`、`panel`。
- `PageRules` 决定它在游戏里多耐打（`hp`）、多高（`wall`），`dress` 给方块加上游戏自己的字段，也能改 `solid` 和 `flat`。
- `WallStyle` 改墙的颜色、加装饰。
- 名字（上面的 `mygame`）用来区分同一张网页上的不同游戏。游戏加进网页的元素要带上 `data-<名字>`，这样不会被当成地图。

### 要注意的

- 坐标都是网页坐标，滚动网页就是移动镜头。
- `panel` 里面还有别的方块，打碎它会把里面的内容一起藏起来。`panel` 和 `link` 默认 `solid: false`。
- 只认整个窗口滚动的网页；浮在屏幕上的固定栏不算地图；读不到别的网站的内嵌页面。

## 许可

MIT，见 `LICENSE`。3D 部分用到的 three.js 也是 MIT，打包时要保留它的声明。
