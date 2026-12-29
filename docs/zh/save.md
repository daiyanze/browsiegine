# 存档和随机数

::demo seed 点按钮换一座城；刷新网页，最后那座还在

## 存档

```ts
import { keep, kept } from '@syndroo/engine';

keep('my-game.v1', { best: 1200, muted: true });

const old = kept('my-game.v1');
const best = typeof old.best === 'number' ? old.best : 0;
```

- 数据存在浏览器的 `localStorage` 里，只在这台设备的这个浏览器里有。
- 没有存过、内容坏了、浏览器不让存，`kept` 都返回一个空对象，不会报错。
- 读出来的每个值都是 `unknown`，用之前要检查。玩家手里可能是很久以前的存档。
- 键名一旦发布就不要改，改了玩家的存档就找不到了。
- 浏览器不让存时，关掉网页之前还记得。

`keepText` 和 `keptText` 存一段原文，适合你自己处理格式的大存档。

## 带种子的随机数

```ts
import { Rng, hashStr } from '@syndroo/engine';

const rng = new Rng(hashStr('第 3 关'));
rng.next();                      // 0 到 1，不含 1
rng.int(6);                      // 0 到 5 的整数
rng.range(10, 20);
rng.pick(['剑', '弓', '盾']);
rng.shuffle([1, 2, 3, 4]);       // 打乱原来的数组
```

同样的种子永远给出同样的一串数。`hashStr` 把文字变成种子，用日期做种子就是每日挑战，用网址做种子就是每张网页各有一关。

`rng.state` 是它走到了哪里。把它和状态一起存下来，读档后就能接着原来的顺序走：

<!-- given: import { Rng } from '@syndroo/engine'; const rng = new Rng(1); -->
```ts
const saved = rng.state;
const again = new Rng(0);
again.state = saved;
```

它不适合加密和抽奖，知道种子的人能算出后面的每一个数。
