# 3D 世界

3D 部分单独引入，2D 游戏不会带上它：

```ts
import { Blocks, Shapes, Stage } from '@syndroo/engine/solid';
```

::demo solid 点左下角的按钮，在高处斜看和第一人称之间切换

底下用的是 three.js 0.188，接口里不出现它的任何东西，所以你不用学它，它以后也能换掉。代价是你拿不到 three.js 的对象，着色器和模型文件也用不了。它适合方块、像素图和立牌组成的世界。

x 向右，z 向镜头，y 向上，和 [Grid](grid.md) 一样，所以格子地图能直接画成 3D。

## Stage

场景、光、雾和镜头。每个游戏一个。

```ts
import { Stage } from '@syndroo/engine/solid';

const canvas = document.querySelector('canvas')!;
let stage: Stage;
try {
  stage = new Stage(canvas);
} catch (e) {
  document.body.textContent = '这个浏览器不支持 3D。';   // 没有 WebGL 时会到这里
  throw e;
}
stage.resize(innerWidth, innerHeight);
stage.light({ sky: '#dfe7ff', ground: '#4c5f9e', soft: 1.6, sun: '#fff', hard: 2.4, from: [-8, 16, 6], over: [0, 0], reach: 20 });
stage.air('#8fa3d9', ['#8fa3d9', 20, 60]);   // 天空，还有从 20 到 60 的雾

// 每一帧，两种镜头选一种，雾只适合第二种
stage.lookDown({ x: 0, z: 0, tall: 10 });                          // 高处斜看，没有透视
stage.look({ x: 0, y: 1.6, z: 5, yaw: 0, pitch: 0, fov: 70 });     // 某个人的眼睛
stage.render();
```

- `yaw` 为 0 时看向 -z，也就是地图的上方，变大是向右转。`pitch` 变大是抬头。
- 高处的镜头离它看的地方有 60 个单位，雾会把一切遮住。用 `lookDown` 时不要传雾，或让雾从 60 以外开始。
- `under(px, py)` 从屏幕上的点找回地面上的点，只能配合 `lookDown`。`spot(x, y, z)` 反过来，给名字和血条定位。
- 每帧调用 `ease(毫秒)`，画得慢时它会自动降低清晰度。
- `cost` 说上一帧画了几次、多少个三角形。
- 名字、准星、分数画在上面另一张 2D 画布上。

## 往里放东西

| 部分 | 放什么 | 怎么用 |
|---|---|---|
| `Shapes` | 不动的方块和面，例如整张地图；或一个整体会动的东西 | 加完后 `weld` 焊成一块 |
| `Blocks` | 一群会动的纯色方块或球：碎屑、弹道、烟；`frame` 之后放的方块属于同一件东西，能一起转向和倾斜，比如一辆车 | 每帧重放 |
| `Balls` | 会滚的光滑球，每个包一张自己的图：号码、条纹、球皮 | 开头给图，每帧 `at` 放位置、`roll` 转动 |
| `Cards` | 一群平面图：站着的人、躺在地上的圈、永远朝镜头的标志 | 每帧重放 |
| `Reliefs` | 像素图加厚成立体，例如武器 | 每帧重放，`hold` 是第一人称手里的 |
| `Sheet` | 铺在地上的一张大图，`drape` 让它随山坡起伏 | 画完画布后 `changed` |
| `Atlas` | 把小图拼在一张大图上，给 `Shapes` 和 `Cards` 用 | 开头加好 |

“每帧重放”的意思是先 `begin`，每个东西 `put` 一次，最后 `end`：

<!-- given: import { Atlas, Cards } from '@syndroo/engine/solid'; declare const stage: import('@syndroo/engine/solid').Stage, people: { x: number; z: number; hurt: boolean }[], picture: HTMLCanvasElement; -->
```ts
const atlas = new Atlas(1024, 1024, true, 8);        // true 是像素画，8 是图之间的空隙
const spot = atlas.add(picture);
const crowd = new Cards(stage, atlas, 64, 'stand');  // 最多 64 个站着的

// 每一帧
crowd.begin();
for (const p of people) crowd.put({ x: p.x, y: 0, z: p.z, w: 1, h: 1.6, spot, flash: p.hurt ? 1 : 0 });
crowd.end();
```

会滚的球这样用。图的宽是高的两倍，绕球一圈；`roll` 收三个轴上的转速，和 x、y、z 同一套方向：

<!-- given: import { Balls } from '@syndroo/engine/solid'; declare const stage: import('@syndroo/engine/solid').Stage, skin: HTMLCanvasElement, dt: number; let x = 0; -->
```ts
const balls = new Balls(stage, 0.5, [skin]);   // 半径 0.5，一张图一个球

// 每一帧：以每秒 2 的速度向右滚
x += 2 * dt;
balls.at(0, x, 0.5, 0);
balls.roll(0, 0, 0, -2 / 0.5, dt);
```

一个整体会动的 `Shapes`，例如球杆、炮管，用 `at` 移动，用 `aim` 指方向：造的时候让它朝 -z。

## 画得快

- 同一种东西不管多少个都只画一次，所以给所有人建一个 `Cards`，别给每个人建一个。
- 只有 `Shapes` 投影子，而且只在它变了以后重算。会动的东西单独建一个，写 `shade: false`，否则每帧都要重算影子。
- 图尽量放进同一个 `Atlas`。
- 换关或退出时，对不用的部分调用 `dispose`。
