# 手机上的各种操作

点、双击、长按、滑动、拖动、双指缩放，手机上常用的操作这里都有，而且每一种用键盘、鼠标和手柄也能做到。游戏不用先问玩家在用什么设备。

::demo touch 上面换一种试：点按、地图、拖牌、上下翻页、长列表。用手机、电脑或手柄都行

## 该用哪个

| 要做什么 | 用什么 | 手指 | 鼠标和触摸板 | 键盘 | 手柄 |
|---|---|---|---|---|---|
| 游戏里的动作 | [`Controls`](#当成动作) | 点、双击、长按、上下左右滑 | 你写的鼠标键 | 你写的键 | 你写的按钮 |
| 一页页翻 | [`Pager`](pager.md) | 左右滑，或[上下滑](pager.md#上下翻页) | 滚轮 | Page Up、Page Down、方向键 | L1、R1、十字键 |
| 长列表 | [`Pager` 的 `list`](pager.md#长列表) | 自由滚动，下拉刷新 | 滚轮 | Page Up、Page Down、方向键，R 刷新 | L1、R1、十字键，西键刷新 |
| 看地图、棋盘、图片 | [`Zoom`](#缩放和移动) | 拖、甩、双指缩放和旋转、双击放大 | 拖、滚轮、双击 | + 和 −，旋转用方括号键 | L2、R2、右摇杆，旋转用 L1、R1 |
| 出牌、整理背包 | [`Drag`](#拖放) | 拖过去，或先点它再点地方 | 一样 | 选中按回车，再选地方按回车 | 一样，用确认键 |
| 别的 | [`Gestures`](#自己处理手势) | 都能拿到 | 都能拿到 | 自己写 | 自己写 |

每次触摸只算其中一种：拖过、长按过、双指动过之后，松手时不会再点到下面的按钮。

从屏幕边缘往里滑没有做，因为 iPhone 和安卓自己用它返回上一页，网页拦不住。

## 当成动作

给 [`Controls`](controls.md) 的动作写上 `touch`，再用 `swipe` 说在哪个元素上：

<!-- given: import { Controls } from 'syndroo'; declare const board: HTMLElement; -->
```ts
const controls = new Controls({
  hit: { keys: ['Space'], pad: ['south'], touch: 'tap' },      // 点一下
  dash: { keys: ['KeyX'], pad: ['west'], touch: 'double' },    // 快点两下
  charge: { keys: ['KeyC'], pad: ['r1'], touch: 'hold' },      // 按住不动
  jump: { keys: ['ArrowUp'], pad: ['north'], swipe: 'up' },    // 往上滑
}, { on: () => true, swipe: board, names: { tap: '点', double: '双击', hold: '长按' } });
```

- 读起来和按键一样：`controls.hit('hit')`。长按的动作在松手之前 `down` 一直是真，适合蓄力。
- 有双击的动作时，点一下要等 0.3 秒才算，因为要看有没有第二下。动作要快的游戏不要在同一个地方用双击。
- `names` 是触屏提示里的说法，不写就没有提示。

## 缩放和移动

放一个盒子，里面的第一个子元素就是要看的东西：

<!-- given: import type { Controls } from 'syndroo'; declare const controls: Controls<any>; declare function choose(x: number, y: number): void; -->
```ts
import { Zoom } from 'syndroo';

const zoom = new Zoom(document.querySelector<HTMLElement>('#map')!, {
  max: 5,                          // 最多放大到 5 倍，默认 4 倍
  controls,                        // 键盘和手柄从这里来
  tap: (x, y) => choose(x, y),     // 点在地图上的哪里，已经换算好了
});

zoom.look(120, 80, 2);   // 直接看某个地方，放大到 2 倍
zoom.zoom(1);            // 慢慢回到原来的大小
```

地图比盒子大时拖不出边，比盒子小时放在正中间。甩一下会再滑一段。

| 选项 | 做什么 |
|---|---|
| `min`、`max` | 最小和最大的倍数，默认 1 和 4 |
| `near` | 双击放大到几倍，默认 2.5；写 0 就没有双击，`tap` 也不用再等 |
| `turn` | 双指也能旋转 |
| `hold(x, y)` | 长按或鼠标右键，给出地图上的位置 |
| `move` | 别的方向来源，例如 `() => controls.move`，让方向键也能移动地图 |
| `draw`、`size` | 自己画，例如画在画布上，和地图在 1 倍时多大 |
| `on`、`still` | 现在能不能动；玩家要不要少一点动画 |

画在画布上时，地图上的一点在 `zoom.x + 位置 * zoom.scale`（没有旋转时）。反过来用 `zoom.place(x, y)`。

## 拖放

```html
<div id="table">
  <div class="slot"><button class="card">A</button><button class="here">放这里</button></div>
  <div class="slot"><button class="here">放这里</button></div>
</div>
```

```ts
import { Drag } from 'syndroo';

new Drag(document.querySelector<HTMLElement>('#table')!, {
  items: '.card',
  into: '.slot',
  can: (card, slot) => slot.children.length < 5,    // 能不能放，可以不写
  drop: (card, slot) => { slot.prepend(card); },    // 真的放过去由你来做
});
```

- 放不下或者没放准，它会自己滑回去。
- 正拿着的有 `data-held`，会放到的地方有 `data-over`，用 CSS 让玩家看清楚。
- 不拖也行：点一下拿起来，再点地方放下，按 Escape 或再点一次算了。键盘和手柄就是这样用的，所以牌和地方里都要有按钮。
- 盒子自己要滚动时写 `scroll: 'y'`，这时手指要先按住一会儿才拿得起来。
- 盒子和它外面的元素不要写 `overflow: hidden`，不然拖出去的部分看不见。

## 自己处理手势

上面都不合适时，用 `Gestures` 直接拿到手指做了什么。位置都从元素的左上角算，单位是像素。

<!-- given: declare const canvas: HTMLCanvasElement; declare const world: { x: number; y: number; scale: number }; declare function menuAt(x: number, y: number): void; -->
```ts
import { Gestures } from 'syndroo';

const hand = new Gestures(canvas, {
  hold: (x, y) => menuAt(x, y),          // 长按，鼠标是右键或按住不动
  move: (g) => {                         // 一根或几根手指在动
    world.x += g.dx;
    world.y += g.dy;
    world.scale *= g.scale;              // 双指张开，或滚轮
  },
});
```

`tap`、`double`、`hold`、`move` 和 `end` 要哪个写哪个。`move` 里还有 `turn`（转了多少弧度）、`fingers`（几根手指）和它们中间的位置。`end` 给出松手时的速度。

在 Chrome 里用模拟的触摸、真的鼠标和按键、模拟的手柄测过。真手机、真手柄和真触摸板还没有试过。
