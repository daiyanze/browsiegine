# 菜单的快捷键

菜单里的选项，不该每次都用方向键一格一格走过去。给按钮写上键，按一下就到；手机上照样点，不显示键名。

::demo shortcuts 按钮上写着现在该按的键；接上手柄，键名会换成手柄的。“退出”要按两次

## 给按钮一个键

有 [`Shell`](shell.md) 时什么都不用建，直接写在网页上：

```html
<section id="title" data-hints>
  <button id="start" data-first>开始</button>
  <button id="rules" data-hot="KeyI" data-hot-pad="view">规则</button>
  <div id="levels" data-hot="Digit1" data-hot-pad="west"></div>   <!-- Choice 的盒子：换下一个 -->
</section>
```

| 写在网页上 | 做什么 |
|---|---|
| `data-hot="KeyI"` | 键盘上的键，写键码。可以写几个，用空格隔开，提示里显示第一个 |
| `data-hot-pad="view"` | 手柄上的按钮，名字和 [`Pad`](controls.md#pad) 一样 |
| `data-hot-less`、`data-hot-pad-less` | 往回换的键，写在一组选项、标签或滑块上 |
| `data-hot-act="pause"` | 这个按钮和 `Controls` 里的某个动作是同一件事。提示显示那个动作的键，玩家换了键也跟着变 |

- 写在普通按钮上，等于点它。写在一组里只选一个的盒子上（例如 [`Choice`](choice.md)），是换到下一个，到头回到第一个，锁着的跳过。写在滑块上是走一格。
- 换选项时焦点不动，所以换完角色按回车还是“开始”。
- 只有现在打开的画面、看得见、没锁住的按钮才算。正在打字、正在等玩家换键时不会触发。
- 同一个键可以用在不同的画面和不同的标签页上。
- 菜单和动作用了同一个键时，菜单开着就归菜单。
- 这些不要用，写了也不会触发：回车、空格、Tab、Esc、方向键，手柄的十字键、下面和右边的按钮。WASD 能用，但会抢走移动焦点的键，`check` 会提醒。

## 显示键名

引擎把键名写进按钮的 `data-hint`（往回的是 `data-hint-less`），跟着设备变，触屏上没有。怎么显示由你的 CSS 定：

```css
[data-hint]:after { content: attr(data-hint); margin-left: 8px; opacity: .6; }
```

不想自己写，就给画面或 `body` 加上 `data-hints`，用引擎备好的样子。想放在别的地方，写 `<kbd data-hint-of="rules"></kbd>`，里面会填上那个按钮的键名；不写 id 就是它所在的那个按钮，`data-hint-of="levels less"` 是往回的键。

键名的叫法变了（例如换了语言），调用 `shell.shortcuts.show()`。

## 返回上一步

每个画面放一个写了 `data-back` 的按钮：手指点它，键盘按 Esc，手柄按返回键，都是同一件事。

```html
<button data-back>返回</button>
```

| 在哪个画面 | 去哪里 |
|---|---|
| 你自己加的画面 | 来之前的那个，焦点回到原来的按钮 |
| `paused` | 继续玩 |
| `done` | 标题 |
| `front` 的面板 | 运行你给的 `back` |

按钮自己的 `onclick` 已经把事情做完时，写 `data-back="own"`。`Settings` 的关闭按钮、`Guide` 的关闭按钮和 `Fit` 收起来的部分已经是这样。没写 `data-back` 的画面和以前一样。

## 要按两次的按钮

重新开始、退出这类不能反悔的，写上 `data-sure`：

```html
<button id="quit" data-hot="KeyR" data-sure="再按一次">退出</button>
```

第一次只把字换成“再按一次”，第二次才真的触发。三秒后、或者画面关掉时还原。点击、快捷键和手柄都一样；手滑连点两下、按着回车不放，都只算一次。等的时候按钮上有 `data-asking`，可以给它换颜色。

## 一行只停一次

难度这种短的选项，可以让整行只占一个位置：上下换行，左右直接改，不用再按确定。

<!-- given: declare const $: (id: string) => HTMLElement; -->
```ts
import { Choice } from 'syndroo';

const level = new Choice($('levels'), { of: ['easy', 'normal', 'hard'], row: true });
```

音量这种两个按钮的，写在网页上：

```html
<div data-row tabindex="0" aria-label="音量" data-hot="KeyV">
  <button data-set="sound" data-by="-1">−</button> <span data-set="sound"></span> <button data-set="sound" data-by="1">+</button>
</div>
```

角色那种大格子不要写 `row`，每个都是一个位置。

## 标签页

一个画面放不下那么多选项时，分成几页，每页一个名字：

```html
<div id="tabs" data-hot="KeyE" data-hot-less="KeyQ" data-hot-pad="r1" data-hot-pad-less="l1">
  <button data-tab="game">这一局</button> <button data-tab="heroes">角色</button>
</div>
<div id="game">…</div>
<div id="heroes">…</div>
```

<!-- given: declare const $: (id: string) => HTMLElement; -->
```ts
import { Tabs } from 'syndroo';

const tabs = new Tabs($('tabs'), { save: 'my-game.tab' });   // save 可以不写
```

| 名字 | 做什么 |
|---|---|
| `now` | 现在是哪一页 |
| `show(id)` | 换到一页 |
| `change(id)` | 选项：每次换页后运行 |
| `close()` | 网页还开着而游戏结束时调用 |

换页不会改别的页上选好的东西，每一页都记得焦点停在哪。按钮的样子用 `[aria-selected=true]` 写。

很长的格子要跟着手指翻，用 [`Pager`](pager.md)。同一个画面里两种都有时，给 `Pager` 另外的键，例如 `keys: ['KeyZ', 'KeyX'], pad: ['l2', 'r2']`，它本来用的 L1 和 R1 就留给标签。

## 在测试里检查

打开一个画面，调用 `shell.check()`，没有问题就是空的：

<!-- given: import type { Shell } from 'syndroo'; declare const shell: Shell<'heroes'>; -->
```ts
for (const name of ['title', 'heroes', 'paused', 'done'] as const) {
  shell.show(name);
  for (const t of shell.check({ bare: true, far: 6, rows: 7 })) console.log(name, t.text);
}
```

| `what` | 说的是 |
|---|---|
| `twice` | 同一个键在两个地方，或者和一个动作（例如暂停）撞了 |
| `taken` | 用了移动、确定或返回的键 |
| `unknown` | 没有这个键，例如把 `KeyR` 写成了 `R` |
| `lost` | 焦点走不到，也没有快捷键；或者能点却不是按钮 |
| `back` | 没有 `data-back` 的按钮，标题不算 |
| `bare` | 没有快捷键。只在写了 `bare: true` 时查，带 `data-first` 的不算 |
| `far` | 从一开始的焦点过去要按的次数超过这个数，有快捷键的不算 |
| `rows` | 一页里的按钮超过这么多行 |

`on` 是 `keys`、`pad` 或 `touch`，`of` 是那些元素。没打开的标签页也会查。你用 `addEventListener` 让一个 `<div>` 能点，它发现不了，所以能点的都用 `<button>`。

## 不用 Shell

棋牌这类自己管画面的游戏，单独建一个：

<!-- given: import { Controls } from 'syndroo'; declare const controls: Controls<never>; declare const panel: HTMLElement; declare function closePanel(): void; -->
```ts
import { Menu, Shortcuts } from 'syndroo';

const open = () => (panel.hidden ? null : panel);
const menu = new Menu(controls.pad, open, () => shortcuts.back());
const shortcuts = new Shortcuts(controls, { open, back: closePanel, menu });

function frame(dt: number): void {
  controls.read();
  menu.read(dt);
}
```

给了 `menu`，键盘的方向键和 WASD 也能移动焦点；什么都没选中时，回车按带 `data-first` 的那个。Esc 会返回，游戏自己已经在听 Esc 时写 `escape: false`。检查用 `shortcuts.check()`。

在 Chrome 里用真的按键、模拟的触屏和模拟的手柄测过。真手机、真手柄和电视遥控器还没有试过。
