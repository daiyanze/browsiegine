# 墙、平台和子弹

几乎每款 2D 游戏都要的三件事：人走到墙边会停，跳起来能站上平台，子弹能打中东西。三样可以只用一样。这不是完整的物理引擎：东西不会自己翻倒、堆叠或互相弹飞。

方块写成 `{ x, y, w, h }`，从左上角算起；圆的东西写成 `{ x, y, r }`，从中心算起。你自己的墙和敌人只要有这几个字段，就能直接传进来。标了 `gone` 的不会挡住任何东西。

## 从上往下看：墙

::demo walls 用 WASD、方向键或按住某处走路；子弹碰到墙会弹开

<!-- given: declare const input: { x: number; y: number }; -->
```ts
import { moveRound } from 'syndroo';

const walls = [{ x: 100, y: 0, w: 20, h: 200 }, { x: 300, y: 120, r: 30 }];
const me = { x: 40, y: 80 };

// 每步一次。这里是这一步要走多远，不是一秒走多远
const met = moveRound(me, 12, input.x * 3, input.y * 3, walls);
if (met.length) { /* 碰到了这些墙 */ }
```

人会贴着墙滑、绕着柱子走。墙再薄、人再快也穿不过去。`pushOut(me, 12, walls)` 只做后一半：把卡在墙里的东西推出来，例如被炸飞之后，或者门关上时。

## 子弹

<!-- given: interface Foe { x: number; y: number; r: number; hp: number } declare const shot: { x: number; y: number; vx: number; vy: number; r: number; seen: Foe[] }, walls: { x: number; y: number; w: number; h: number }[], foes: Foe[]; declare function spark(x: number, y: number): void; -->
```ts
import { allHits, firstHit, touches } from 'syndroo';

const toX = shot.x + shot.vx / 60, toY = shot.y + shot.vy / 60;
const wall = firstHit(shot.x, shot.y, toX, toY, shot.r, walls);
const foe = firstHit(shot.x, shot.y, toX, toY, shot.r, foes, (f) => shot.seen.includes(f));   // 打过的不再算

if (foe && (!wall || foe.at < wall.at)) foe.what.hp--;
else if (wall) spark(wall.x, wall.y);
```

要看子弹走过的整段路，才知道打中了什么：快的子弹这一步还在敌人前面，下一步就到后面了。结果里有打中了谁（`what`）、在这段路的哪里（`at`，0 到 1）、子弹当时的位置（`x`、`y`），以及被打的那一面朝哪边（`nx`、`ny`），画火花和反弹时用。

| 函数 | 回答什么 |
|---|---|
| `firstHit(x0, y0, x1, y1, r, 全部, 跳过)` | 子弹先打中什么，没有就是 `null`。`r` 为 0 时也能用来看两点之间有没有遮挡 |
| `allHits(x0, y0, x1, y1, r, 全部)` | 这条路上的所有东西，近的在前，做激光用 |
| `touches(a, b)` | 两样东西有没有重叠，捡金币、近身攻击和爆炸时用 |

## 从侧面看：平台

::demo jump A D 走，空格跳，S 从薄平台落下；手机上按住一侧走，按上半边会跳

<!-- given: declare const input: { x: number; jump: boolean; down: boolean }; declare let tick: number; declare function thud(speed: number): void; declare function lose(): void; -->
```ts
import { letGo, moveBody, newBody, stepPlatforms } from 'syndroo';
import type { Platform } from 'syndroo';

const all: Platform[] = [
  { x: 0, y: 300, w: 400, h: 60 },                                        // 实心方块，四面都挡
  { x: 120, y: 220, w: 90 },                                              // 不写 h：薄平台，能从下面跳上去
  { x: 400, y: 300, w: 100, y2: 250, h: 110 },                            // 斜坡
  { x: 520, y: 250, w: 60, path: { dx: 120, dy: 0, secs: 4 } },           // 来回移动
  { x: 720, y: 250, w: 60, sink: { by: 30, speed: 60, back: 30 } },       // 踩上去会下沉
];
const me = newBody(50, 300, 20, 32);   // (x, y) 是两脚中间

function step(): void {
  me.vx = input.x * 200;
  if (input.jump && me.air < 0.1) me.vy = -560;   // 刚走出边缘时也还能跳
  if (input.down) letGo(all, me);                 // 从脚下的薄平台落下去

  stepPlatforms(all, ++tick / 60, 1 / 60);        // 先动平台，再动上面的人
  const bump = moveBody(all, me, 1 / 60, { gravity: 1500, fall: 800, step: 6 });
  if (bump.landed > 400) thud(bump.landed);
  if (bump.crushed) lose();
}
```

- `moveBody` 会自己改 `vx` 和 `vy`：撞墙后朝墙的速度归零，落地后不再下落。
- 它告诉你 `side`（左边撞墙是 -1，右边是 1）、`head`（撞到头）、`landed`（落地时多快）和 `crushed`（被会动的方块夹住了）。
- `me.on` 是脚下平台在列表里的位置，所以不要打乱或缩短这个列表。平台碎了，就给它标上 `gone`。
- `step` 是不用跳就能走上走下的方块边缘有多高。走斜坡不需要 `step`。
- 斜坡的底在 `y` 下面 `h` 处，所以 `h` 要大于 `y` 和 `y2` 的差。
- `firstHit` 也能直接用平台列表，包括斜坡。薄平台不挡子弹。

人和人之间不会互相推开。这些函数会看你传进来的每一样东西，几百个没问题；再多就只传附近的。单位由你定，但长度、速度和重力要用同一套。里面没有任何随机，所以适合[联机](lan.md)和回放。
