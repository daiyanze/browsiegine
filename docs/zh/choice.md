# 选角色、难度和地图

开始画面上总有几组“多选一”的按钮：角色、难度、地图。`Choice` 管一组：标出选中的那个，锁住还不能选的，记住玩家上次选了什么。按钮长什么样，还是由你的网页和 CSS 决定。

::demo choice 选一个角色、难度和地图，开始一次，月球就解锁了；刷新后选的都还在

## Choice

<!-- given: import { Synth } from 'syndroo'; declare const sound: Synth<'click'>; declare function start(): void; declare function portrait(h: string): HTMLCanvasElement; declare const heroName: Record<string, string>, about: HTMLElement; declare const wins: number; -->
```ts
import { Choice } from 'syndroo';

const $ = (id: string) => document.getElementById(id)!;

const level = new Choice($('levels'), {
  of: ['easy', 'normal', 'hard'],                  // 有哪些可选
  usual: 'normal',                                 // 一开始选哪个，不写就是第一个
  save: 'my-game.level',                           // 存在哪个名字下
  draw: (v) => ({ easy: '简单', normal: '普通', hard: '困难' })[v]!,
});

const hero = new Choice($('heroes'), {
  of: ['fox', 'bear', 'owl'],
  save: 'my-game.hero',
  may: (h) => h !== 'owl' || wins >= 3,            // 猫头鹰要赢三次才能选
  draw: (h) => [portrait(h), heroName[h]],         // 按钮里放什么：字、图，或几样一起
  name: (h) => heroName[h],                        // 只有图时，读屏软件和鼠标提示用的名字
  change: (h) => { about.textContent = heroName[h]; },
  press: () => sound.play('click'),
  twice: () => start(),                            // 双击直接开始
});
about.textContent = heroName[hero.value];          // 一开始的那个不会触发 change
```

网页里只要一个空的盒子：`<div id="levels" aria-label="难度"></div>`。

| 名字 | 做什么 |
|---|---|
| `value` | 现在选的。也可以写它，不在列表里或锁着的不会被选上 |
| `show()` | 重新问一遍 `of`、`may`、`draw` 和 `name`。换了语言、解锁了新的、列表变了时调用。按钮还是原来那些，焦点不会丢 |
| `close()` | 网页还开着而游戏结束时调用 |

| 选项 | 做什么 |
|---|---|
| `of` | 可选的值，文字、数字或真假。会变的写成函数，例如 Mod 加了角色 |
| `may` | 现在能不能选。正选着的变得不能选时，换成 `usual`，它也不行就换成第一个能选的。全都不能选时保持不变，适合只能看着房主选的客人 |
| `change(value, hand)` | 选的变了。`hand` 是真表示玩家自己按的，是假表示程序改的，或者原来那个不能选了 |
| `press` | 每按一下都会来，按在已经选中的上面也算，适合放声音 |
| `was` | 游戏自己存档时，用它代替 `save`，把存着的值直接交进来。旧存档里已经没有的值会被忽略 |

- 每个 `save` 都要用自己的名字，发布后不要改。
- 一组的选择影响另一组时，在 `change` 里调用另一组的 `show()`。
- 鼠标、手指和键盘不用多做什么。手柄交给 [`Shell`](shell.md) 或 [`Menu`](controls.md#menu)：移动只是移过去，按下才算选。

一行短的选项想用左右直接改，写 `row: true`；想一按就换，给盒子写 `data-hot`，或者用 `key` 和 `pad` 给每个按钮一个键，见[菜单的快捷键](shortcuts.md)。

## 样子

| CSS 里写 | 是什么 |
|---|---|
| `#levels [aria-pressed=true]` | 选中的那个 |
| `#levels button:disabled` | 锁着的 |
| `#levels [data-value=hard]` | 某一个 |

要给某个按钮加类名，在 `draw` 里写，它的第二个参数就是按钮。按钮也可以自己先写在网页里，给每个加上 `data-value`，并且不写 `draw`：

```html
<div id="levels" aria-label="难度">
  <button data-value="easy">简单</button>
  <button data-value="normal">普通</button>
  <button data-value="hard">困难</button>
</div>
```

放不下的时候，给盒子加上 `data-fold` 和 `data-once`，[`Shell`](shell.md#让画面放得下) 会把它收成一个按钮，选好就自己关上。

只管多选一。一次要选好几个的（例如带五个技能），还是自己写。

在 Chrome 里用真的按键和鼠标、模拟的触屏和手柄测过，真手机和真手柄还没有试过。
