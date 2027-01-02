# 像 App 一样翻页

选关卡、选角色、翻商店，一屏放不下时就分成几页。`Pager` 管翻页：页面跟着手指走，松手时按快慢决定翻过去还是弹回来，到头了只能再拉动一点。同一组页面，鼠标滚轮、键盘和手柄也能翻，不用判断玩家在用什么。

::demo pager 用手指滑、滚轮、方向键、Page Up 和 Page Down，或者手柄都能翻页；滑的时候不会误点关卡

## Pager

网页里放一个盒子，它的每个子元素就是一页：

```html
<div id="worlds">
  <div>第一页的按钮</div>
  <div>第二页的按钮</div>
</div>
```

<!-- given: import type { Shell } from 'syndroo'; declare const shell: Shell<any, any>; declare function dots(page: number): void; -->
```ts
import { Pager } from 'syndroo';

const pager = new Pager(document.querySelector<HTMLElement>('#worlds')!, {
  controls: shell.controls,            // 键盘和手柄从这里来
  turn: (page) => dots(page),          // 换到了另一页，例如更新下面的小圆点
});

pager.turn(1);     // 往后一页，到头了得到假
pager.go(3);       // 滑到第四页；pager.go(3, true) 直接到，不滑
```

| 玩家用什么 | 怎么翻 |
|---|---|
| 手指 | 左右滑，页面跟着手指。快速一甩，或者拉过一半再松手，就翻过去 |
| 鼠标、触摸板 | 滚轮，触摸板也能左右划 |
| 键盘 | Page Up 和 Page Down；在 [`Shell`](shell.md) 的画面里，方向键走到页边上也会翻 |
| 手柄 | L1 和 R1；十字键或摇杆走到页边上也会翻 |

- **滑动不会误点。** 手指移动超过 10 个像素就不算点了，松手时在哪个按钮上都不会触发。所以按钮照常写 `onclick`，不用自己区分。
- 页面还在滑时，手指按下去会把它接住，这一下也不算点。
- 盒子要有高度，每一页和盒子一样大。页面上下还能照常滚动。
- 看不见的页上的按钮选不到，读屏软件也读不到。
- 系统里开了“减少动态效果”时，松手后直接到位。游戏里自己有这个设置的，用 `still` 告诉它。
- 加了或减了几页之后，调用 `show()`。

| 名字 | 做什么 |
|---|---|
| `page` | 现在是第几页，从 0 开始。正在滑时是要去的那一页 |
| `at` | 画面现在的位置，1.5 是第二页和第三页的正中间 |
| `pages`、`moving` | 一共几页，是不是还在动 |
| `turn(by)`、`go(page, now)` | 翻几页，去某一页 |
| `show()`、`close()` | 页数变了；不再需要了 |

| 选项 | 做什么 |
|---|---|
| `turn(page, hand)` | 换了页。`hand` 是真表示玩家自己翻的，适合放声音 |
| `on` | 现在能不能翻。藏起来的本来就不会翻 |
| `start` | 从第几页开始 |
| `gap` | 两页之间空多少像素 |
| `keys`、`pad` | 换成别的键和手柄按钮，各写两个，先往前再往后 |
| `way` | `'y'` 是上下翻，见下面 |
| `list`、`more`、`fresh`、`pull` | 长列表，见下面 |
| `wheel` | 在哪个元素上滚轮也算，例如整个画面；写 `false` 就不管滚轮 |

按键的提示写 `<kbd data-act="pageBack"></kbd>` 和 `<kbd data-act="pageOn"></kbd>`，和[别的动作](controls.md#按钮提示)一样会跟着设备变。没有 `Controls` 时不写 `controls`，只有 Page Up 和 Page Down 管用，手柄自己调用 `turn`。

### 上下翻页

写 `way: 'y'`，页面就一页在上一页在下，像刷短视频那样一屏一屏地滑。手感、不误点、滚轮和按键都和左右翻一样，方向键和十字键改成走到上下边上时翻。

<!-- given: import { Pager } from 'syndroo'; declare const box: HTMLElement; -->
```ts
new Pager(box, { way: 'y' });
```

这时每一页里面不要再上下滚动，同一根手指分不清要哪个。左右翻和上下翻可以套在一起。

### 长列表

写 `list: true`，盒子里就是一条长列表，想滚到哪就停在哪，不按页停。滚动由浏览器来做，和手机上别的列表一样顺。

<!-- given: import { Pager, type Controls } from 'syndroo'; declare const box: HTMLElement; declare const controls: Controls<any>; declare function load(from: number): Promise<HTMLElement[]>; -->
```ts
new Pager(box, {
  list: true,
  controls,
  more: async () => {                          // 快到底了，再拿一些
    const rows = await load(box.children.length);
    box.append(...rows);
    return rows.length > 0;                    // 给出 false 就是没有了
  },
  fresh: async () => {                         // 在顶上往下拉，松手刷新
    box.replaceChildren(...await load(0));
  },
});
```

- 列表跟着手指走，松手后带着惯性继续滑，再慢慢停下，再按一下就停住。惯性用浏览器自己的；有的 App 里打开的网页没有，或者列表变长时断了，这时由引擎接着滑，减速的快慢和 iPhone 一样，滑到头会弹一下。
- Page Up、Page Down 和 L1、R1 一次翻一屏，会留下一点上一屏的内容。方向键和十字键走到哪一行，那一行就滚进来。
- `page` 和 `pages` 按屏数算，`turn` 在滚到另一屏时运行。
- `more` 没做完之前不会再问。做完后列表还不够长，会接着问。
- `pull(by)` 说拉下来多少，1 表示松手就刷新，刷新时也是 1，用来显示“松手刷新”。拉下时整个盒子往下移，提示放在盒子后面就会露出来。键盘按 R、手柄按西键也能刷新，动作名是 `pageFresh`。
- 横着的长列表加上 `way: 'x'`，它没有下拉刷新。
- `more` 和 `fresh` 可以都不写。自己改了列表之后调用 `show()`。

### 自己画页面

页面画在画布上，或者排法特别时，用 `of` 说有几页，用 `draw` 自己画。动的时候每帧调用一次，停下时最后一次是整数：

<!-- given: import { Pager } from 'syndroo'; declare const canvas: HTMLCanvasElement; declare function drawWorld(n: number, x: number): void; -->
```ts
const pager = new Pager(canvas, {
  of: () => 8,
  draw: (at) => {
    for (const n of [Math.floor(at), Math.floor(at) + 1]) drawWorld(n, (n - at) * innerWidth);
  },
});
```

没有这一页时也会问到，例如第一页再往右拉时 `n` 是 -1，这时不画就行。

## Swipe

只想知道手指怎么滑，用 `Swipe`。游戏里的动作不用它，直接在 [`Controls`](controls.md#滑动) 里写 `swipe`。

<!-- given: declare const card: HTMLElement; declare function away(): void; -->
```ts
import { Swipe } from 'syndroo';

const swipe = new Swipe(card, {
  way: 'x',                                            // 只管左右，上下留给网页滚动
  move: (x) => { card.style.translate = `${x}px`; },   // 离按下的地方多远
  end: (x, y, speed) => {                              // 松手，和那时的速度，每秒多少像素
    if (Math.abs(x) > 120 || Math.abs(speed) > 500) away();
    else card.style.translate = '';
  },
});
```

`swipe(side)` 每次滑动只来一次，方向一清楚就来，不等松手。滑过之后，松手时带出的那一下点击会被挡掉。第二根手指按下时，这次滑动作废，`end` 得到的都是 0。

别的手势，例如双指缩放和拖放，见[手机上的各种操作](touch.md)。

在 Chrome 里用模拟的触摸、真的按键和滚轮、模拟的手柄测过。真手机和真手柄还没有试过。
