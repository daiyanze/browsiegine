# 把网页变成地图

引擎能把任意网页变成一张能碰撞、能打坏、还能完全复原的地图。浏览器插件和书签脚本里的游戏就是这样做的。坐标都是网页坐标，滚动网页就是移动镜头。

::demo page 点“开始”，用方向键走，点击打坏东西，按 Esc 复原；手机上左边拖动走路，右边点一下打

[首页](index.md)的两个按钮是更完整的例子。跳平台的源码在 [examples/hop](https://github.com/daiyanze/syndroo/tree/main/examples/hop)，它还能打包成浏览器插件，在任何网页上开始。

## 四个部分

| 部分 | 做什么 |
|---|---|
| `PageMap` | 读网页，把元素变成方块；碰撞、视线、找空位 |
| `PageFx` | 对网页的全部改动，以及复原 |
| `Input` | 键盘、鼠标和触屏，游戏期间网页收不到 |
| `Walls` | 斜俯视的游戏给元素画出立体的墙，侧视和俯视不需要 |

`PageMap` 和 `PageFx` 都要一个名字，两处写成一样的。你加进网页的元素要带上 `data-<名字>`，这样它不会被当成地图。

## PageMap

它只读网页，从不改动。网页可能很大，所以每帧只读一小会儿。

<!-- given: import { PageMap } from '@syndroo/engine'; declare const dt: number; let look = 0; const me = { x: 0, y: 0 }; const map = new PageMap({ hp: () => 1, wall: () => 0, dress: (b) => b }, 'x'); -->
```ts
map.observe();       // 开始留意网页的变化
map.startScan();

// 每一帧
if (map.scanning) map.scanStep(4);          // 最多用 4 毫秒
if ((look -= dt) <= 0) {
  look = 0.4;                               // 每隔零点几秒跟上网页的变化
  map.refreshVisible(scrollX, scrollY, scrollX + innerWidth, scrollY + innerHeight);
  map.maybeRescan(performance.now());
}
const touched = map.resolve(me, 12);        // 把半径 12 的圆推出去，返回碰到的方块
```

每个方块有位置（`x`、`y`、`w`、`h`）、对应的元素 `el`，还有 `role`，说明它是什么：

| `role` | 是什么 |
|---|---|
| `picture` | 图片、视频、画布、图标、内嵌页面 |
| `button` | 按钮、勾选框、下拉菜单 |
| `field` | 输入框 |
| `heading` | 标题 |
| `link` | 文字链接 |
| `panel` | 有边框、阴影或底色的盒子 |
| `ad` | 广告位 |

引擎只说它是什么，在游戏里意味着什么由你决定。这就是构造函数的第一个参数：

```ts
import { PageMap } from '@syndroo/engine';
import type { PageBlock } from '@syndroo/engine';

interface Thing extends PageBlock { loot: number }

const map = new PageMap<Thing>({
  hp: (role, w, h) => (role === 'picture' ? 20 : 5),        // 多耐打
  wall: () => 0,                                             // 墙有多高，斜俯视才用
  dress: (b) => {
    if (b.role === 'heading') b.solid = true;                // 能不能碰到、打到
    return Object.assign(b, { loot: b.w * b.h > 40000 ? 3 : 1 });   // 加上自己的字段
  },
}, 'my-game');
```

常用的还有 `query`（一块区域里的方块）、`visibleAt`（这个位置是什么）、`segClear`（两点之间有没有挡住）、`findFree`（附近哪里有空位）。全部列在[接口一览](api.md#PageMap)里。

## PageFx

<!-- given: import { PageFx } from '@syndroo/engine'; declare const map: import('@syndroo/engine').PageMap, block: import('@syndroo/engine').PageBlock; -->
```ts
const fx = new PageFx('my-game');
fx.init();

fx.hit(block, 1, 0);           // 抖一下
map.kill(block);               // 从地图上拿掉
fx.destroy(block);             // 从网页上打碎
const word = fx.knockWord(200, 150);   // 敲掉窗口里这一点上的词，返回它的样子，你可以让它飞出去

fx.restore();                  // 全部复原
```

- `kill` 管地图，`destroy` 管网页，两个都要调用。
- `mark` 记住现在，`rollback` 退回到那一刻，适合重新开始一关。地图上的方块要再用 `map.revive` 复活。
- 退出时一定要调用 `restore`。网页是别人的，要还回原样。

## Input

游戏期间键盘、鼠标和滚轮都归游戏，网页一个也收不到。

<!-- given: import { Input } from '@syndroo/engine'; -->
```ts
const input = new Input();
input.attach();

// 每一帧
const side = +input.down('KeyD', 'ArrowRight') - +input.down('KeyA', 'ArrowLeft');
if (input.hit('Space')) { /* 刚按下 */ }
if (input.clicked) { /* 点在窗口的 input.mouseX、input.mouseY */ }
input.endFrame();              // 每帧最后调用

input.detach();                // 还给网页
```

手机上要给构造函数一个参数，说明哪里是摇杆：`new Input({ steers: (x) => x < innerWidth / 2, wake: () => sound.wake() })`。之后 `input.push()` 是摇杆推向哪里，别处点一下就是 `clicked`。

## 做不到的

- 只认整个窗口滚动的网页。在小框里滚动的内容，位置会对不上。
- 浮在屏幕上的固定栏不算地图。
- 读不到别的网站的内嵌页面里面，只能把它当成一整块。
- `panel` 里还有别的方块，打碎它会把里面的一起藏起来，所以它和 `link` 默认打不坏。
- 有些网站的安全设置不许外来脚本，书签脚本在那里起不来，浏览器插件可以。
