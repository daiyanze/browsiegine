# 斜看的场地和球

这一页的两样东西常常一起用，也能分开用：`GroundView` 用普通的 2D 画布画出有远近的平地，`stepBall` 让球飞、弹、滚。

::demo ball 点一下地面，从那里投篮；白点是算出来的路线

## GroundView

坐标里 x 向右，y 向镜头，z 向上。

<!-- given: declare const canvas: HTMLCanvasElement, g: CanvasRenderingContext2D, players: { x: number; y: number }[]; declare function drawPlayer(x: number, y: number, k: number): void; -->
```ts
import { GroundView } from '@syndroo/engine';

const view = new GroundView();
view.size(canvas.width, canvas.height);
view.look({ x: 0, y: 14, z: 8, tilt: 0.45, fov: 0.6 });   // 站在哪，低头多少，看多宽

for (const p of players.sort(GroundView.order)) {          // 远的先画
  const s = view.at(p.x, p.y);
  drawPlayer(s.x, s.y, s.k);                                // k 是那里一个单位有几个像素
}
const spot = view.back(200, 300);                           // 屏幕上的点落在地面哪里，天空是 null
```

`flat(s)` 告诉你地上的圆在那里看起来有多扁，画影子和脚下的圈时用。点在镜头后面时 `k` 是 0，不要画。

## 球

球的状态是纯数据，规则里没有随机，同样的球永远飞出同样的路线。

```ts
import { newBall, stepBall } from '@syndroo/engine';
import type { BallRules, Solid } from '@syndroo/engine';

const RULES: BallRules = {
  r: 0.11, gravity: 9.8,
  bounce: 0.6, grip: 0.8,   // 落地后上下和前后各留多少速度
  roll: 1.2,                // 滚动时每秒慢多少
  air: 0.01,                // 空气阻力
  curl: 0.25, calm: 0.4,    // 旋转让它拐多少弯，旋转每秒消掉多少
};
const post: Solid = { id: 'post', kind: 'bar', ax: 3, ay: 0, az: 0, bx: 3, by: 0, bz: 2.4, r: 0.06, bounce: 0.5 };

const ball = newBall(0, 0, 1);
ball.vx = 12;
for (const hit of stepBall(ball, RULES, [post], 1 / 60)) {
  if (hit.id === 'post' && hit.speed > 3) { /* 当！ */ }
}
```

能撞的东西有三种：`bar`（圆杆，例如门柱）、`box`（方块，例如篮板；`bounce` 很小时像网）、`ring`（能让球穿过去的圆环）。撞地面时 `id` 是 `ground`。球再快也不会穿过细杆。

| 函数 | 回答什么 |
|---|---|
| `toss(from, to, 秒, 规则)` | 用什么速度抛出去，几秒后正好到那里 |
| `rollFor(多远, 到时多快, 规则)` | 地滚球要用多大速度 |
| `rollTime(多远, 初速, 规则)` | 滚到那里要多久，滚不到是 `Infinity` |
| `foresee(ball, 规则, 障碍, dt, 几个点, 隔几步)` | 球接下来会在哪，给电脑玩家和辅助线用 |

单位由你定，但长度、速度和重力要用同一套。`ball.held` 不是 -1 时表示有人拿着，`stepBall` 不会动它。
