# 快速开始

你需要 Node.js 和一个能打包 TypeScript 的工具。这里用 esbuild，引擎自己的检查用的也是它。

## 装上

```bash
mkdir my-game && cd my-game
npm init -y
npm install git+https://github.com/daiyanze/browsiegine.git
npm install -D esbuild
```

引擎没有发布到 npm，直接从 GitHub 装。装完请在 `package.json` 里写明用哪一次提交，这样引擎以后怎么变都不影响你：

```json
"dependencies": {
  "browsiegine": "git+https://github.com/daiyanze/browsiegine.git#提交号"
}
```

提交号在[提交记录](https://github.com/daiyanze/browsiegine/commits/main)里找。想换版本，就改掉 `#` 后面的部分，再运行一次 `npm install`。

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

拿到的是 TypeScript 源码，所以编辑器能直接跳到引擎的实现。`tsconfig.json` 至少要这样：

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
