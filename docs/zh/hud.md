# 提示和箭头

“第三波来了”要显示几秒再消失，任务目标跑出画面时要有个箭头指过去。什么时候显示、放在哪里由引擎算，长什么样由你来画。

::demo hud 跟着箭头捡星星：WASD 或方向键走，手机上按住往哪走。一直顶着世界的边走，“世界到头了”不会盖掉捡到星星的提示

## Notice

同一时间只显示一条，时间到了自己消失。

```html
<div id="note" role="status"></div>
```

<!-- given: declare const dt: number, paused: boolean; -->
```ts
import { Notice } from 'syndroo';

const note = document.getElementById('note')!;
const notice = new Notice((text) => {          // 换了一条，或没有了（null）
  note.hidden = text === null;
  if (text !== null) note.textContent = text;
});

notice.say('木头不够');                        // 显示 2.5 秒
notice.say('首领来了', 4, 1);                  // 显示 4 秒，重要程度 1
notice.say('木头不够');                        // 首领那条还在，这条不显示
notice.after('躲开红色的地方', 3);             // 等前面的都消失再显示

// 每一帧
if (!paused) notice.step(dt);                  // 暂停时不调用，提示也停住
```

| 名字 | 做什么 |
|---|---|
| `say(what, secs, rank)` | 马上显示，换掉现在的。现在那条的 `rank` 更高时不显示，返回假 |
| `after(what, secs, rank)` | 排在后面，一定会显示。没有别的时马上显示 |
| `step(dt)` | 每帧一次 |
| `clear()` | 全部收掉，连排队的也不要。开新的一局时用 |
| `now` | 现在显示的，没有就是 `null` |
| `left` | 还剩几秒，没有就是 0 |

- `rank` 不写是 0。一样重要时，后来的换掉先来的。
- `secs` 写 `Infinity` 会一直留着，直到换成别的或 `clear`。
- 内容不一定是文字。标题、小字和颜色可以放在一起：`new Notice<{ big: string; small: string; tone: string }>(…)`。
- 写上 `role="status"`，读屏软件会把提示念出来。
- 画在画布上时不用给函数，每帧读 `now` 就行。快消失时变淡：`g.globalAlpha = Math.min(1, notice.left * 2)`。
- 它不管一次显示好几条的列表，例如“谁打倒了谁”。

## atEdge

目标在画面里时返回 `null`，不在时说出箭头画在哪里、朝哪边。

<!-- given: import { Camera } from 'syndroo'; declare const cam: Camera, g: CanvasRenderingContext2D, k: number; declare const goal: { x: number; y: number }; -->
```ts
import { atEdge } from 'syndroo';

// k 是 fillWindow 返回的数。先算出目标在屏幕上的位置
const x = (goal.x * cam.scale + cam.ox) / k, y = (goal.y * cam.scale + cam.oy) / k;
// 箭头能放的范围：四周留 40，下面多留 120 给手机按钮
const edge = atEdge(x, y, { x: 40, y: 40, w: innerWidth - 80, h: innerHeight - 200 });
if (edge) {
  g.setTransform(k, 0, 0, k, edge.x * k, edge.y * k);
  g.rotate(edge.turn);                         // 0 是朝右
  g.beginPath(); g.moveTo(18, 0); g.lineTo(-10, -14); g.lineTo(-10, 14); g.fill();
}
```

- 目标和范围用同一种单位就行，屏幕的或世界的都可以。
- 箭头在范围中心到目标的连线上。玩家不在画面中心时（例如走到了世界的边），把玩家的位置写成第四个参数，箭头就从玩家指过去。
- 目标一走出范围，箭头就从它所在的地方出现，不会跳。所以目标被按钮挡住时也会有箭头。
- 好几个目标就各算一次。箭头叠在一起时它不会挪开。

3D 里用 `stage.toward` 代替 `stage.spot`。目标在镜头后面时，`spot` 返回 `null`，`toward` 会告诉你它在哪一侧：

<!-- given: import type { Stage } from 'syndroo/solid'; declare const stage: Stage, goal: { x: number; y: number; z: number }; -->
```ts
import { atEdge } from 'syndroo';

const [x, y] = stage.toward(goal.x, goal.y, goal.z);
const edge = atEdge(x, y, { x: 40, y: 40, w: innerWidth - 80, h: innerHeight - 80 });
```
