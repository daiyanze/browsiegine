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
npm test        # 类型检查、各部分的单独检查、样例能玩能复原、文档里的代码和例子都对
```

- `src/` 不能引用外面的任何文件，也不能提到某一款游戏；只有 `src/solid/` 能引用 three.js。`test/engine.mjs` 和 `test/hop.mjs` 会检查。
- 至少两款游戏真的要用的东西才放进来。每个文件只做一件事。
- 改完推送后，游戏再换到新的提交号，换之前不受影响，随时能退回去。
- `examples/hop/` 是只用引擎做的小样例“在网页上跳平台”。`npm run hop` 生成 `examples/hop/out/index.html`，打开就能玩。
- `test/hop.mjs` 和 `test/docs.mjs` 要用 Playwright 和 Chrome，路径写在文件开头。

## 文档

https://daiyanze.github.io/browsiegine/ ，中文和英文，每个部分都有能直接运行的例子和源码。

- 正文在 `docs/zh` 和 `docs/en`，两种语言要一起改，加新页要在 `docs/build.mjs` 开头登记。
- 例子在 `docs/demos`，每个都是完整的小程序，页面上运行的和显示的源码是同一个文件。
- 接口一览由源码里的注释自动生成，不用手写。
- `npm run docs` 生成到 `docs/out`，打开前要起一个静态服务器，例如 `npx esbuild --servedir=docs/out`。
- 文档里的 `ts` 代码会做类型检查。片段里缺的变量写在代码前一行的 `<!-- given: … -->` 里，页面上不显示。
- 合并到 `main` 后由 `.github/workflows/docs.yml` 自动发布。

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
