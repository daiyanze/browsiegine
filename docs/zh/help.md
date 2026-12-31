# 常见问题和参与

## 没有声音

浏览器只许在按下时开始出声。检查有没有在点击、触摸或按键的处理里调用 `wake`。iPhone 侧面的静音开关也会让它安静。

## 按键没有反应

- 游戏在内嵌框架里时，要先点一下它。
- `Keys` 的第二个参数返回假时不管键盘。
- 每一步的最后有没有调用 `flush`？在 `steps` 外面调用，会漏掉只按了一下的键。

## 画面是糊的

画布的像素要比 CSS 像素多。用 [`fillWindow`](draw.md#铺满窗口) 的返回值当缩放倍数。像素画还要写 `g.imageSmoothingEnabled = false`。

## 切回标签页后游戏跳了一下

`dt` 最多 0.1 秒，所以只会走几步。如果想完全停住，在 `visibilitychange` 里暂停，回来时调用 `loop.rest()`。

## 能在哪些浏览器里用

引擎的例子按 Chrome 111 和 Safari 16.4 打包，自动检查在 Chrome、Mac 的 Safari、iPhone 模拟器和安卓模拟器里跑，真手机和 Firefox 没有自动检查。碰到别的浏览器或真手机上的问题，请[告诉我们](https://github.com/daiyanze/syndroo/issues)。

## 能商用吗

能。引擎是 MIT 许可，保留 `LICENSE` 里的声明即可。3D 部分用到的 three.js 也是 MIT，用了它就要保留它的声明。

## 改引擎

```bash
git clone https://github.com/daiyanze/syndroo.git
cd syndroo
bun install
bun run test
bun run docs     # 生成这份文档，在 docs/out
```

想边改引擎边试游戏，在游戏的目录里运行 `npm link ../syndroo`，试完运行 `npm install` 换回去。

提交改动前请知道这几条：

- `src/` 不引用外面的任何文件，也不提到某一款游戏。只有 `src/solid/` 能引用 three.js。
- 至少两款游戏真的要用的东西才放进来。每个文件只做一件事。`src/lan/` 是例外，它是给大家用的联机接口。
- 已有的行为变了，要在改动说明里写清楚。
- 文档在 `docs/zh` 和 `docs/en`，例子在 `docs/demos`。`bun run test` 会检查文档里的代码能不能通过类型检查，例子能不能跑。
