# 快速开始

需要 [Node.js](https://nodejs.org) 20 或更新的版本。一条命令就能建好一个能玩、能改的游戏；后面讲的是怎么一步步自己搭。

## 一条命令

```bash
npx syndroo@latest new my-game
cd my-game
npm run dev
```

打开它显示的地址：收星星，躲开石头，按空格可以冲过去。改了代码，网页会自己刷新。同一个 Wi-Fi 下的手机可以打开 `Network` 后面那个地址。

| 文件 | 里面是什么 |
|---|---|
| `src/rules.ts` | 规则和数值。从这里改起，例如 `SPEED` 或 `MORE` |
| `src/main.ts` | 操作、声音和画面 |
| `public/index.html`、`public/style.css` | 标题、暂停、结束画面和它们的样子 |

`npm run check` 检查类型。`npm run build` 把 `public` 文件夹准备好，放到任何静态网站上就行。

游戏里的文字跟着你系统的语言，也可以用 `--lang zh` 或 `--lang en` 指定。已经有东西的文件夹它不会动。用 `pnpm dlx` 或 `bunx` 代替 `npx`，就会用它们来安装。0.5.0 之后的版本才有这条命令。

## 自己搭

这样做需要一个能打包 TypeScript 的工具。这里用 esbuild，上面那条命令和引擎自己的检查用的也是它。

## 装上

```bash
mkdir my-game && cd my-game
npm init -y
npm install syndroo
npm install -D esbuild
```

npm 会把装到的版本写进 `package.json`。0.3 到 0.4 这样的版本之间接口还会变，但只有你运行 `npm install syndroo@latest` 时才会换过去。每一版改了什么，见 [Releases](https://github.com/daiyanze/syndroo/releases)。

想试还没发布的改动，可以从 GitHub 装某一次提交，提交号在[提交记录](https://github.com/daiyanze/syndroo/commits/develop)里找。这样拿到的是 TypeScript 源码，要由你的打包工具处理：

```json
"dependencies": {
  "syndroo": "git+https://github.com/daiyanze/syndroo.git#提交号"
}
```

0.2 和更早的版本叫 `@syndroo/engine`，只能从 GitHub 装。怎么换过来，见 [0.3.0 的说明](https://github.com/daiyanze/syndroo/releases/tag/v0.3.0)。

## 一张网页

新建 `index.html`：

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>我的游戏</title>
<style>
  body { margin: 0; }
  canvas { position: fixed; inset: 0; width: 100%; height: 100%; touch-action: none; }
</style>
<canvas></canvas>
<script type="module" src="main.js"></script>
```

## 第一个游戏

把下面的源码存成 `main.ts`。先在画面上点一下，再用方向键或 WASD 收星星，也可以按住画面让方块跟过去。

::demo first open 收星星，方向键、WASD 或按住画面

它分成四块，后面的每个例子也是这样：输入、状态、规则、画面。规则只看输入和状态，画面只读状态。为什么这样分，见[规则和画面](rules.md)。

## 跑起来

```bash
npx esbuild main.ts --bundle --format=esm --outfile=main.js --servedir=. --watch
```

打开终端里显示的地址就能玩，改了代码刷新网页即可。要发布时：

```bash
npx esbuild main.ts --bundle --format=esm --minify --outfile=main.js
```

把 `index.html` 和 `main.js` 放到任何静态网站上就行。

## 编辑器里的类型检查

包里带着类型说明，编辑器认得引擎的每个部分。`tsconfig.json` 至少要这样：

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true
  }
}
```

## 让 AI 帮你写

npm 包里带着这份文档，AI 能查到你装的这个版本的正确写法。在游戏目录里运行一次下面的命令，Claude Code、Cursor 等工具就会自己找到它：

```bash
npx skills sync
```

它只是链接到装好的包，所以升级引擎后，AI 读到的就是新文档。不想运行命令，也可以直接叫 AI 先读 `node_modules/syndroo/skills/syndroo/SKILL.md`。

只能上网查的 AI，从 [llms.txt](https://syndroo.com/llms.txt) 开始读。这里的每一页也都有 Markdown 版：把网址里的 `.html` 换成 `.md`，没有 `.html` 就在末尾加上 `.md`。从 GitHub 安装的包里只有源码，请用这个办法。
