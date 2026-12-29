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
```

拿到的是 TypeScript 源码，由游戏自己的打包工具（esbuild）一起打包。

想边改引擎边试游戏：在游戏的目录里运行 `npm link ../browsiegine`，改完引擎重新构建游戏就生效；试完运行 `npm install` 换回写明的版本。

## 改引擎

```bash
npm install
npm test        # 类型检查、各部分的单独检查、样例在三种网页上能玩、能完全复原
```

- `src/` 不能引用外面的任何文件，也不能提到某一款游戏；只有 `src/solid/` 能引用 three.js。`test/engine.mjs` 和 `test/hop.mjs` 会检查。
- 至少两款游戏真的要用的东西才放进来。每个文件只做一件事。
- 改完推送后，游戏再换到新的提交号，换之前不受影响，随时能退回去。
- `examples/hop/` 是只用引擎做的小样例“在网页上跳平台”。`npm run hop` 生成 `examples/hop/out/index.html`，打开就能玩。
- `test/hop.mjs` 要用 Playwright 和 Chrome，路径写在文件开头。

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

## AI 工坊

让玩家用自己的 AI 给游戏做关卡、武器、物品或故事，从 `browsiegine/workshop` 单独引入，不用它的游戏不会带上它。玩家填接口地址和密钥，取到模型列表后自己选一个模型。AI 只写数据，不写代码；数据按游戏定的字段读取，没要的东西一律丢掉。

| 部分 | 做什么 |
|---|---|
| `findModels` | 连上一个地址，给出整理好的地址和模型列表，也用来检查地址和密钥对不对。Claude 用它自己的格式，其余地址都按 OpenAI 兼容格式，包括自己电脑上的 Ollama。`writes: false` 是按名字猜它写不了文字 |
| `connect` | 选好模型后得到一个 `Ask`：问题进，文字出，边写边给，能中途停下。游戏也可以给自己的 `Ask` |
| `choice`、`choose` | 记住上次的地址和模型。密钥只有玩家同意才记 |
| `group`、`text`、`num`、`pick`、`color`、`list`、`rows` | 字段：告诉 AI 要写什么、范围多大，再按这个读回来。`rows` 是用字母画的地图，少一两格会自动补 |
| `make` | 一句话变成一件内容。格式或游戏自己的检查不过，就把问题发回去重写，最多三次 |
| `look` | 单独检查一件内容，例如从文件读进来的 |
| `Shelf` | 做过的内容，存在玩家的浏览器里，坏的和过时的会略过 |

```ts
import { connect, findModels, group, make, num, text, type Kind, type Of } from 'browsiegine/workshop';

const fields = group({ name: text('名字', 12), damage: num('伤害', 5, 40), wait: num('两次之间几秒', 0.2, 2) });
type Weapon = Of<typeof fields>;
const WEAPON: Kind<Weapon> = {
  about: '这是什么游戏，什么样的武器才好玩……',
  fields,
  sample: { name: '回旋拖鞋', damage: 12, wait: 0.8 },
  check: (w) => (w.damage / w.wait > 60 ? ['damage / wait is over 60, that is too strong'] : []),
};

const { url, models } = await findModels({ url: '玩家填的地址', key: '玩家填的密钥' });
const ask = connect({ url, key: '玩家填的密钥' }, models[0]);   // 让玩家选，不要替他选
const { made } = await make(ask, WEAPON, { wish: '会飞回来的拖鞋', language: '简体中文' });
```

要注意的：

- 只给单机用。别人没有这些内容，一局里用了它，就不要让这一局联机。
- 密钥从网页直接发给玩家填的地址，不经过别处。它不会出现在错误文字和存下的内容里。除了自己电脑和家里网络上的地址，只接受 `https`，也不跟着跳转走。
- 记在浏览器里的密钥，同一个网站上的任何脚本都读得到。放游戏的网站上不要有来路不明的脚本。
- 有的接口不让网页直接调用，浏览器分不清这和断网，两种都是 `unreachable`。Ollama 要先用 `OLLAMA_ORIGINS` 允许游戏的网址，Chrome 还会问一次能不能访问本机。
- 出错都是 `LinkError`，`trouble` 说明是哪一种；三次都没做对是 `MakeError`。给玩家看的话由游戏自己写。
- AI 写的字只能当文字显示，不要当网页代码插进去。

`examples/level/` 是完整的样例“让 AI 做一关”。`npm run level` 生成 `examples/level/out/index.html`，从硬盘直接打开就能用。`test/workshop.mjs` 用假的接口测试，不会真的去问 AI。

## 许可

MIT，见 `LICENSE`。3D 部分用到的 three.js 也是 MIT，打包时要保留它的声明。
