<img src="docs/icon/icon.svg" width="96" height="96" alt="">

# Syndroo

自研的网页游戏引擎，用 TypeScript 写。引擎管主循环、操作、手机传感器、麦克风和摄像头、声音、存档、镜头、粒子、角色图、3D 画面和网页地图；规则、数值、电脑玩家和每款游戏自己的画法由游戏写。

## 在游戏里用

```bash
npm install syndroo
```

```ts
import { Loop, Keys } from 'syndroo';         // 2D 和通用部分
import { Stage, Shapes } from 'syndroo/solid'; // 3D，单独引入，2D 游戏不会带上它
import { openWebGPU } from 'syndroo/solid/webgpu'; // 3D 默认用 WebGL 画，想用 WebGPU 时再引入
import { Room, Match, Voice, Chat } from 'syndroo/lan'; // 局域网联机、语音和文字聊天，单独引入，单机游戏不会带上它
import { ServerRoom } from 'syndroo/server'; // 服务器上的房间，不占座位，不需要网页
import { ModKind, ModFrame, enter } from 'syndroo/mods'; // 让玩家给游戏加 Mod，单独引入
import { findModels, make } from 'syndroo/workshop'; // AI 工坊：玩家用自己的 AI 做内容，单独引入
```

npm 包里是 JavaScript 和类型说明，由游戏自己的打包工具（esbuild）一起打包。

想用还没发布的改动，可以写明 GitHub 上的某一次提交，拿到的是 TypeScript 源码：

```json
"dependencies": { "syndroo": "git+https://github.com/daiyanze/syndroo.git#<提交号>" }
```

0.2 和更早的版本叫 `@syndroo/engine`，怎么换过来见 `releases/0.3.0.md`。

想边改引擎边试游戏：在游戏的目录里运行 `npm link ../syndroo`，改完引擎重新构建游戏就生效；试完运行 `npm install` 换回写明的版本。

## 改引擎

动手前先读 [AGENTS.md](AGENTS.md)：怎么做一项改动，以及踩过的坑。

```bash
bun install
bun run test   # 类型检查、各部分的单独检查、样例能玩能复原、文档里的代码和例子都对
```

- `src/` 不能引用外面的任何文件，也不能提到某一款游戏；只有 `src/solid/` 能引用 three.js。`test/engine.mjs` 和 `test/hop.mjs` 会检查。
- 至少两款游戏真的要用的东西才放进来。每个文件只做一件事。例外是 `src/lan/`：联机是引擎对外的功能，先做好接口，游戏再一款一款接上。
- 发布新版后，游戏再换到新的版本号，换之前不受影响，随时能退回去。
- `examples/hop/` 是只用引擎做的小样例“在网页上跳平台”。`bun run hop` 生成 `examples/hop/out/index.html`，打开就能玩。
- `examples/level/` 是 AI 工坊的样例“让 AI 做一关”。`bun run level` 生成 `examples/level/out/index.html`，从硬盘直接打开就能用。`test/workshop.mjs` 用假的接口测试，不会真的去问 AI。
- `test/repo.mjs` 检查仓库自己的规矩：有没有漏跑的测试、不能改的名字、更新说明是不是两种语言。不用浏览器，一秒跑完。
- `test/lan.mjs` 会用两个标签页真的玩一局；在 `services/meet` 里装过依赖的话，也用真的配对服务再玩一局。
- `test/solid.mjs` 用 WebGL 和 WebGPU 各画一遍同样的画面，比较像素。改 `src/solid/` 里的着色器时两种都要改，都在 `painter.ts` 和 `gpu.ts` 里。
- `test/match.mjs` 在模拟的网络上量朋友那边晚多少、卡不卡、预测错时回弹多少，也看网络挤满时大家会不会一起少发、平时会不会变慢，不用浏览器。`bun test/match.mjs show` 列出各种网络下的数字。
- `test/server.mjs` 检查服务器上的房间，用真的 WebSocket，不用浏览器，约 16 秒。`bun test/lan.mjs server` 用两个网页在样例的服务器上玩一局。
- `test/teams.mjs` 检查分队：换队、抢最后一个位置、换房主、断线回来，也在服务器的房间里试，不用浏览器。
- `test/dark.mjs` 检查光照和被墙挡住的视线，也要用 Playwright 和 Chrome。
- `test/collide.mjs` 检查撞墙、平台和子弹，不用浏览器。
- `test/typing.mjs` 检查打字时按键不会传给游戏。`bun test/lan.mjs chat` 只试样例里的文字聊天，包括输入法和手机。
- `test/controls.mjs` 用真的按键、鼠标和触摸，加上一个假手柄，检查 `Controls`。
- `test/shell.mjs` 同样检查 `Shell`：标题、暂停、结束的切换，切走自动暂停，按住的键不会误点新出现的按钮。
- `test/settings.mjs` 检查 `Settings`：设置页上的按钮、实际多响、改键、外面的网页统一控制，以及下次打开还记得。
- `test/guide.mjs` 检查 `Guide`：操作说明页怎么打开和关掉，按键跟着设备变，当场改键，和朋友一起玩时不停下。
- `test/fit.mjs` 检查 `Fit`：画面放不下时先收紧、再把设定收成按钮，转方向、换语言后重新排。
- `test/senses.mjs` 用假的传感器、麦克风和摄像头检查 `Motion`、`Mic` 和 `Webcam`，不用真设备。
- `test/mods.mjs` 用真的浏览器检查 Mod：写错时报的位置和行号对不对，坏的 Mod 会不会拖垮游戏，能不能联网或读到网页的存储。
- `test/together.mjs` 检查联机时的 Mod：房主发、逐个同意、自己先装好、中途加入、重连、换房主，以及框里的一局。`bun test/together.mjs frame` 只跑其中一种。
- `test/assets.mjs` 用会丢文件、不回应、断网的假网络检查 `Assets`。
- `test/handover.mjs` 会让房主退出、崩溃、睡着或断网，看别人能不能接着当，聊天会不会丢，约半分钟。
- `test/back.mjs` 会让人断网、刷新或关掉网页，看能不能回到原来的座位，两个房主会不会合成一局，约半分钟。
- `test/phone/lan.ts` 是量真 Wi-Fi 能几个人一起玩的网页 `/lan.html`：一台开房间，其他扫码，从 4 人测到最多 32 人，最后一档再测一次挤的时候自动少发，每台手机会假扮几个人，最后复制结果。它要连配对服务，用 `MEET=https://… bun run docs` 写进去，或在网址后加 `?meet=https://…`。`test/lan-page.mjs` 只检查这一页能从头走到尾，不看快慢。
- `test/solid.mjs`、`test/hop.mjs`、`test/docs.mjs`、`test/typing.mjs`、`test/controls.mjs`、`test/shell.mjs`、`test/fit.mjs`、`test/settings.mjs`、`test/guide.mjs`、`test/senses.mjs`、`test/assets.mjs`、`test/mods.mjs`、`test/together.mjs`、`test/workshop.mjs`、`test/handover.mjs`、`test/back.mjs` 和 `test/lan.mjs` 要用 Playwright 和 Chrome，路径写在文件开头。
- 每个 PR 都会在 GitHub 上跑 `.github/workflows/browsers.yml`：Chrome 跑全部测试，WebKit 跑它能跑的，再在 Mac 的 Safari、iPhone 模拟器和安卓模拟器里打开 `test/phone/page.ts` 真的点一遍。做法和命令写在 `test/phone/run.mjs` 开头。加了新功能，在 `page.ts` 里也加一项；文档的例子会自动跟着试。
- 真手机打开 https://staging.syndroo.com/check.html ，照着提示点，最后把结果复制下来。传感器、麦克风、摄像头和声音好不好听，只有这样才试得到。
- 量真手机有多快，打开 https://staging.syndroo.com/speed.html ：反复画 2D 和 3D 的场景 10 分钟，看发热后会不会变慢，最后复制结果。代码在 `test/phone/speed.ts`；`test/speed.mjs` 只检查这一页能从头走到尾，不看快慢。

## 文档

https://syndroo.com ，中文和英文，每个部分都有能直接运行的例子和源码。

- 正文在 `docs/zh` 和 `docs/en`，两种语言要一起改。
- 例子在 `docs/demos`，每个都是完整的小程序，页面上运行的和显示的源码是同一个文件。
- 接口一览由源码里的注释自动生成，不用手写。
- 给 AI 看的版本也自动生成：网站上的 `llms.txt` 和每页的 `.md`，以及 npm 包里的 `skills/syndroo`。只有 `docs/skill.md`（写法步骤和常见错误）是手写的。新页只要写进 `docs/markdown.mjs` 开头 `GROUPS` 里它所属的那一组。
- `bun run docs` 生成到 `docs/out`，打开前要起一个静态服务器，例如 `bunx esbuild --servedir=docs/out`。
- 文档里的 `ts` 代码会做类型检查。片段里缺的变量写在代码前一行的 `<!-- given: … -->` 里，页面上不显示。
- GitHub 按分支自动发布到 Cloudflare，流程在 `.github/workflows/deploy.yml`，设置在 `wrangler.jsonc`：
  - `main` 是正式版，由 Worker `syndroo` 发布到 https://syndroo.com 。
  - `develop` 是试用版，由 Worker `syndroo-staging` 发布到 https://staging.syndroo.com ，要登录才能看。
  - 要在仓库的 Secrets 里存 `CLOUDFLARE_API_TOKEN` 和 `CLOUDFLARE_ACCOUNT_ID`。令牌只需要这两个 Worker 的 Editor 权限。
  - 想重新发布一次，在 Actions 页的 Deploy 里点 Run workflow，选 `main` 或 `develop`。
  - 改动先合并到 `develop` 看效果，再从 `develop` 合并到 `main`。

## 发版

每次发版，网站、GitHub Release 和 npm 包一起更新，全部自动：

1. 在 `develop` 上把 `package.json` 的版本号改成新的，写好 `releases/<版本号>.md`，中文和英文都写，它就是 Release 页的内容。
2. 从 `develop` 合并到 `main`。`deploy.yml` 更新网站，`publish.yml` 建好标签 `v<版本号>` 和 Release，再把 `syndroo` 发到 npm。

版本号没变时不建新的 Release，也不发 npm。中途失败了，在 Actions 页重新运行失败的那一步就行，已经发出去的会跳过。

- npm 包由 `npm/build.mjs` 生成到 `dist/npm`：`src/` 编译成 JavaScript，旁边附上类型说明。`bun run package` 生成并检查。直接从 GitHub 安装的人拿到的仍是 `src/`。
- npm 不用存令牌。它在包的设置里认准这个仓库的 `publish.yml`（Trusted Publisher），所以这个文件不能改名。
- 发到 npm 的版本不能覆盖，也很难撤回。
- 只有首个版本，或者自动发布坏了时，才在本地手动发：`bun run package`，再 `npm publish ./dist/npm --access public`；`0.3.0-beta.1` 这样的试用版还要加 `--tag beta`。不能在仓库根目录直接发：那里是源码，`"private": true` 就是用来挡住它的。

## 局域网联机

用法见文档的[局域网联机](https://syndroo.com/zh/lan)。完整的例子是 `examples/duo/`（2 到 4 人抢星星），`bun run duo` 生成，用 `?meet=tabs` 打开就能在两个标签页之间试。玩家靠 `services/meet/` 里的小服务找到彼此，怎么部署见那里的 README。

也可以让一台电脑专门当服务器，自己不玩，见[服务器](https://syndroo.com/zh/server)。`bun run duo` 之后运行 `bun examples/duo/server.mjs`，它会列出要打开的网址。

手机也可以当手柄，画面留在电脑上，见[手机当手柄](https://syndroo.com/zh/remote)。例子是 `examples/swing/`（拿手机当球拍），`bun run swing` 生成。

## 许可

MIT，见 `LICENSE`。3D 部分用到的 three.js 也是 MIT，打包时要保留它的声明。
