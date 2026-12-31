# 画面

2D 的画面用普通的 Canvas 2D 来画，引擎只给几样常用的东西：镜头、特效、像素角色和描边字。

::demo camera A D 走，空格跳；手机上点左边或右边往那边跳

## 铺满窗口

<!-- given: declare const canvas: HTMLCanvasElement; -->
```ts
import { fillWindow } from 'syndroo';

const k = fillWindow(canvas);   // 每个 CSS 像素对应几个画布像素，最多 2
canvas.getContext('2d')!.setTransform(k, 0, 0, k, 0, 0);
```

它会清空画布，所以在开头和 `resize` 时调用，不想清空时别调用。

## Camera

<!-- given: import { Camera } from 'syndroo'; declare const me: { x: number; y: number }, dt: number; declare const canvas: HTMLCanvasElement, g: CanvasRenderingContext2D; -->
```ts
const cam = new Camera(1600, 900);        // 世界有多大
cam.scale = canvas.height / 450;          // 画面从上到下看到 450 个单位

// 每一帧
cam.glide(me.x, me.y, dt);                // 平滑地跟过去，帧率不同也一样快
cam.frame(canvas.width / cam.scale, 450); // 不越过世界的边
cam.settle(dt);                           // 震动慢慢停下
const [jx, jy] = cam.jitter();
g.setTransform(cam.scale, 0, 0, cam.scale, cam.ox + jx, cam.oy + jy);
```

- `cam.shake(8)` 震动 8 个单位。同时来几次只算最强的一次，不会越加越大。
- `jitter` 没有规律，`off(tick)` 有规律，都行。
- 玩家在系统里设了“减少动态效果”时，镜头不会震。
- 整个世界都放得下时，用 `whole(宽, 高)` 把它摆在正中，不用跟随。

## 明暗

在世界上盖一层黑，有光的地方挖亮。光可以是圆的，也可以被墙挡住。

::demo dark 按住或拖动来移动灯，也可以用 WASD

<!-- given: declare const cam: { ox: number; oy: number; scale: number }, me: { x: number; y: number }, fires: { x: number; y: number }[], walls: { x: number; y: number; w: number; h: number }[]; declare const canvas: HTMLCanvasElement, g: CanvasRenderingContext2D; -->
```ts
import { Dark, sight } from 'syndroo';

const dark = new Dark('#0b1030');          // 夜晚的颜色

// 每一帧，画完世界之后、画分数之前
const x = -cam.ox / cam.scale, y = -cam.oy / cam.scale;
dark.begin(x, y, canvas.width / cam.scale, canvas.height / cam.scale, 0.8);   // 多黑，0 到 1
for (const f of fires) dark.light(f.x, f.y, 160);                             // 圆形的光，照 160 远
dark.light(me.x, me.y, 260, 1, { shape: sight(me.x, me.y, 260, walls) });     // 被墙挡住的光
dark.draw(g);                              // 盖到世界上
```

- `light` 的第四个数是亮度，0 到 1。`core: 0.6` 让里面六成一直全亮。要让火堆闪动，每帧稍微改一点大小就行。
- `dark.show(shape)` 把一整块均匀照亮，适合表示“这个人看得见哪里”。
- `sight` 的墙可以是一组方块和圆，也可以是 [Grid](grid.md)。别的地形就传一个函数，说明往某个方向能看多远。再后面的数是光能照进墙里多深，这样看得见墙的边。
- `new Dark(color, 960)` 用更多像素，影子的边更清楚。柔和的光用默认的 480 就够。
- 它只管画面。敌人看不看得见你，要由规则来算，比如用 `grid.clear`。
- `dark.canvas` 就是那层黑，可以画进小地图，也可以用 `Sheet` 铺在 3D 世界的地上。

## Bits

尘土、火花、光圈、飘起来的数字，这些转眼就没、不影响规则的东西。

::demo bits 点一下画面

<!-- given: declare const x: number, y: number, dt: number; declare const g: CanvasRenderingContext2D; -->
```ts
import { Bits } from 'syndroo';

const bits = new Bits('#131a33');          // 描边的颜色
bits.puff(x, y, 10);                       // 一小团尘土
bits.add({ kind: 'word', x, y, vy: -60, t: 0.7, r: 24, word: '+10', color: '#ffd23d' });
bits.act(0.5, (c, k) => {                  // 自带画法，k 从 0 到 1
  c.globalAlpha = 1 - k;
  c.fillRect(x - k * 50, y - 2, k * 100, 4);
});
bits.draw(g, dt);                          // 每帧一次，暂停时 dt 传 0
```

现成的种类有 `dot`、`ring`、`star`、`line`、`word` 和 `act`。每个都能加上：

| 字段 | 做什么 |
|---|---|
| `t` | 活几秒 |
| `r` | 多大 |
| `vx`、`vy` | 每秒飞多远 |
| `fall` | 往下掉得越来越快 |
| `drag` | 越飞越慢 |
| `turn`、`spin` | 转到哪、转多快。现成的几种不看它，自己的画法里用 |

自己的种类写在第二个参数里，上面例子里的 `chip` 就是。同时最多 260 个，再多的不会加进去，第三个参数能改。要分前后几层，就各建一个 `Bits`。

## Figures

一张小像素图，画成描了边、能压扁拉长的角色。

<!-- given: declare const g: CanvasRenderingContext2D; -->
```ts
import { Figures } from 'syndroo';

// 每张图宽 16 高 16，脚站在第 8 列、第 15 行
const art = new Figures<'cat' | 'dog'>(16, 16, 8, 15);
await art.load({ cat: ['cat-stand.png', 'cat-run.png'], dog: ['dog.png'] });

art.draw(g, 'cat', 1, '#131a33', { x: 100, y: 200, face: -1, size: 3, tall: 0.9, wide: 1.1 });
art.draw(g, 'dog', 0, '#131a33', { x: 160, y: 200, size: 3 }, '#ffffff');   // 整个变白，挨打时用
```

一个 `Figures` 里的图必须一样大。`wide`、`tall`、`lean`、`turn` 都从脚算起，所以压扁时脚不离地。描过边的图会留着，同一种颜色不会重做。

## words

<!-- given: declare const g: CanvasRenderingContext2D; -->
```ts
import { words } from 'syndroo';

words(g, '第一波', 320, 80, 40, '#ffffff', '#131a33');   // 字号 40，白字深边
```

用的是系统自带的中文粗体字，不用下载字体。
