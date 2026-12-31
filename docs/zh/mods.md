# 让玩家加 Mod

玩家用自己写的文件改你的游戏：改数值，或者加新的武器、敌人和规则。你只说明游戏开放什么，读文件、检查、隔离运行和报错由引擎做。从 `syndroo/mods` 单独引入，不支持 Mod 的游戏不会带上它。

::demo mods 改右边的代码再点运行。故意写错一处，看它怎么告诉你错在哪里

## 说明开放什么

```ts
import { ModKind, color, group, map, num, run, texts, type ModOf } from 'syndroo/mods';

interface Game { heal(hp: number): void }            // 交给 Mod 的东西，由你定

const STARS = new ModKind({
  call: 'Stars',                                     // Mod 里写 Stars.mod({ ... })
  api: 1,
  parts: {
    drops: map(group(
      { name: texts(20), points: num(-20, 20, true), color: color() },   // 必须写
      { speed: num(20, 400), caught: run<(game: Game) => void>() },      // 可以不写
    ), 8, ['star']),                                 // 最多 8 种，star 是游戏自己的
  },
});
type StarsMod = ModOf<typeof STARS>;                 // 类型自动得出
```

| 形状 | 是什么 |
|---|---|
| `num`、`flag`、`color`、`pick` | 范围内的数字、真假、`#ff4d4d` 这样的颜色、几个里选一个 |
| `text`、`texts` | 一段文字；或者每种语言一段，用 `textIn` 取出来 |
| `list`、`map` | 一列同样的东西；Mod 自己起编号的一组东西 |
| `group` | 固定的几个键，多写的键会报错 |
| `run` | 函数，只有 `.js` 的 Mod 能有 |

每个 Mod 都要写 `api`、`id`、`version` 和 `name`，还可以写 `about` 和 `author`，这些不用你声明。两个数要互相配合这类规则，写在 `check` 里。

## Mod 长什么样

只改数值的可以是 JSON 文件，要加行为就写成脚本：

```js
Stars.mod({
  api: 1,
  id: 'gold-rush',
  version: '1.0.0',
  name: { zh: '淘金', en: 'Gold rush' },
  drops: {
    nugget: { name: '金块', points: 5, color: '#ffcc00', caught(game) { game.heal(1); } },
  },
});
```

## 网页这一边

游戏和 Mod 一起跑在一个隔离的框里，所以网页要把整个游戏的代码交给它。先把游戏打包成一个文件。

<!-- given: declare const box: HTMLElement; declare const input: HTMLInputElement; declare function show(text: string): void; -->
```ts
import { ModFileError, ModFrame, readModFile } from 'syndroo/mods';

const script = await (await fetch('game.js')).text();

input.onchange = async () => {
  try {
    const mod = await readModFile(input.files![0]);
    const frame = new ModFrame(box, {
      script, mods: [mod], html: '<canvas></canvas>',
      data: { lang: 'zh', best: 1200 },
      onSay: (said) => console.log(said),            // 游戏说的话，例如成绩
      onProblem: (p) => {
        show(`${p.mod} ${p.line ?? ''} ${p.at} ${p.text}`);
        if (p.why === 'stuck') frame.stop();
      },
    });
  } catch (e) {
    if (e instanceof ModFileError) show(e.why);      // big、empty 或 kind
  }
};
```

`box` 要有自己的大小，框会填满它。一次可以放几个 Mod，网页上直接写的代码用 `modFile('mod.js', 代码)`。

## 游戏这一边

<!-- given: import { ModKind, group, map, num, run } from 'syndroo/mods'; interface Game { heal(hp: number): void } declare const game: Game; const STARS = new ModKind({ call: 'Stars', api: 1, parts: { drops: map(group({ points: num(0, 9) }, { caught: run<(game: Game) => void>() }), 8) } }); -->
```ts
import { enter } from 'syndroo/mods';

const door = enter<{ lang: string; best: number }>();     // 不在框里时是 null
const mods = door ? door.load(STARS) : [];                // 只有没问题的

for (const mod of mods) for (const [id, drop] of Object.entries(mod.drops ?? {})) {
  door!.run(mod, `drops.${id}.caught`, () => drop.caught?.(game));
}
door?.say({ score: 30 });                                 // 交给网页的 onSay
```

- 调用 Mod 的函数都要经过 `door.run`。函数出错时，网页会收到位置和行号，这个函数不再被调用，游戏继续。
- Mod 有问题时只是不加载它，其他的照常。
- 只给 Mod 一个小对象，不要给整个游戏。它传来的数字用 `within` 限制范围。
- 框里存不了东西，`keep` 关掉就忘。成绩用 `door.say` 交给网页去存。
- 图片、声音和字体不能从网址加载。网页先取好，用 `data` 传 `Blob` 进来。

## 版本

改了接口，旧的 Mod 不能用了，就把 `api` 加一。旧的还能用时，写上 `since`，例如 `api: 3, since: 2` 收第 2 版和第 3 版。版本不对时，只告诉作者是 Mod 太旧还是游戏太旧。

## 隔离到什么程度

- Mod 读不到你的网页、cookie 和网站的存储，不能发普通的网络请求，不能开新窗口，也不能把框换成别的网页。
- 为了最后这一点，第一次用 `ModFrame` 后，这张网页上其他的框也不能再打开新地址。需要的写进 `frames`，例如 `frames: ['https://www.youtube.com']`。
- 浏览器还没有办法禁止 WebRTC，所以 Mod 仍可能把框里的东西传出去。不要把密钥或玩家的隐私放进 `data`。
- Mod 和游戏在同一个框里，能改游戏，也能假装游戏说话。`onSay` 收到的都要检查，成绩不能用来排名或发奖。
- Mod 写了死循环时，如果浏览器让框单独运行，8 秒后会收到 `stuck`，可以关掉它再开。如果新开的框也马上 `stuck`，就请玩家关掉网页重来。否则整张网页会一起停住，只能关掉网页，Safari 就是这样。
- 游戏自己出错时，Safari 只给 `Script error.` 这一句。Mod 出错时，在哪个浏览器都有说明和行号。
- 你的网站如果设了内容安全策略（CSP），要允许内嵌脚本，不然框里的游戏不会启动。最好也允许 `data:` 脚本，Safari 才说得出 Mod 错在哪里。
