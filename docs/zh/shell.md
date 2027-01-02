# 游戏外壳

几乎每个游戏都有标题、暂停和结束三个画面，也都要处理同样的麻烦：切走标签页要暂停，手柄断了要暂停，手柄和键盘要能选按钮，提示要跟着设备换。`Shell` 把这些一次做好，画面长什么样还是由你的网页和 CSS 决定。

::demo shell 接方块：玩到一半切到别的标签页再回来，游戏停在暂停画面等你

## Shell

每个画面是网页上的一个元素，同一时间只显示一个。玩的时候（`play`）全部收起。

```html
<section id="title"><button id="start" data-first>开始</button></section>
<section id="paused" hidden><button id="on" data-first>继续</button> <button id="leave">回标题</button></section>
<section id="done" hidden><button id="again" data-first>再来一局</button></section>
```

<!-- given: declare const sim: { over: boolean; step(x: number, jump: boolean): void }; declare function newRound(): void; declare function draw(between: number): void; -->
```ts
import { Loop, Shell } from 'syndroo';

const $ = (id: string) => document.getElementById(id)!;
const shell = new Shell({ title: $('title'), paused: $('paused'), done: $('done') }, {
  jump: { keys: ['Space'], pad: ['south'] },   // 动作，写法和 Controls 一样
});

const start = () => { newRound(); shell.show('play'); };
$('start').onclick = $('again').onclick = start;
$('on').onclick = () => shell.resume();
$('leave').onclick = () => shell.show('title');

const loop = new Loop((dt) => {
  shell.read(dt);                              // 每一帧开头读一次
  if (shell.going) loop.steps(dt, () => {      // 暂停时不走
    sim.step(shell.controls.move.x, shell.controls.hit('jump'));
    shell.controls.flush();                    // 每一步读完后调用
    if (sim.over) shell.show('done');
  });
  draw(loop.between);
});
loop.start();
```

`Shell` 自己会建好 [`Controls`](controls.md) 和 [`Menu`](controls.md#menu)，用 `shell.controls` 读操作，不要再另外建。

| 名字 | 做什么 |
|---|---|
| `show(name)` | 换到一个画面：`title`、`play`、`paused`、`done`，或你自己加的 |
| `pause()`、`resume()` | 暂停，和回到暂停前的画面。没在玩时调用 `pause` 什么也不会发生 |
| `now` | 现在是哪个画面 |
| `playing` | 玩家现在能不能操作 |
| `going` | 规则现在要不要走 |
| `device` | 玩家现在用的：`keys`、`touch` 或 `pad` |

## 它替你做的事

- 切到别的标签页、别的应用或别的窗口时暂停，回来后等玩家自己继续。用触屏时，只是弹出键盘或系统消息不会暂停。
- 正在用的手柄断开时暂停。
- P 和手柄的菜单键暂停或继续，触屏上给一个 `data-b="pause"` 的按钮也行。想换键，在动作里写 `pause: { keys: ['KeyO'], pad: ['view'] }`。Esc 总能暂停和返回。
- 打开画面时，焦点落在带 `data-first` 的按钮上，没有就落在第一个。方向键、WASD 和手柄都能移动焦点。
- 换画面时，按着的键都会松开。游戏结束时还按着跳，不会误点刚出现的“再来一局”。
- 手柄的返回键：暂停时继续，结束时回标题。结束时按 Esc 不会关掉成绩，除非那里有 `data-back` 的按钮。
- 按钮的快捷键、每个画面统一的返回，写在网页上就行，见[菜单的快捷键](shortcuts.md)。

## 跟着画面和设备换样子

`body` 上的 `data-screen` 是现在的画面，`data-device` 是玩家用的设备，CSS 直接用：

```css
body:not([data-screen=play]) #hud { display: none; }
body:not([data-device=touch]) #thumbs { display: none; }
[data-device=pad] button:focus { outline: 4px solid #fff; }
```

按键的名字写成 `<kbd data-act="jump"></kbd>`，会自动填上现在该按的键，见[按钮提示](controls.md#按钮提示)。

## 让画面放得下

同一个标题画面，在电脑上刚好，在横着拿的手机上可能要滚三屏。给画面加上 `data-fit`，`Shell` 就会让它放进窗口：窗口变了、手机转了方向、换了语言、内容变多，都会重新排。

::demo fit 很长的菜单：单独打开它，把窗口拉高拉矮，设定会收成按钮，再放回来

```html
<section id="title" data-fit data-close="好了">
  <h1>我的游戏</h1>
  <button id="start" data-first>开始</button>
  <div data-fold="地图" data-once>…</div>    <!-- 不是人人都要改的，写上名字 -->
  <div data-fold="难度" data-once>…</div>
  <p data-fold="玩法">…</p>
</section>
```

放得下时，所有东西照常显示。放不下时依次这样做，够了就停：

1. 画面带上 `data-tight`，你在 CSS 里让它省一点地方，例如标题小一些、去掉装饰。
2. 带 `data-fold` 的部分从最后一个开始，一个个收成按钮。按钮上写着名字和现在选的是什么，点开是单独一页。所以把最常用的放前面，“开始”和“设置”按钮不要放进去。

| 写在网页上 | 做什么 |
|---|---|
| `data-fit` | 写在画面上：让它放进窗口 |
| `data-close` | 写在画面上：返回按钮上的字，不写是 OK |
| `data-fold="名字"` | 写在一部分上：放不下时可以收起来 |
| `data-once` | 写在一部分上：选好就自动返回 |
| `data-now` | 写在一部分上：按钮上显示的选择。不写就用带 `aria-pressed="true"` 或 `aria-checked="true"` 的那几个的字 |
| `data-folds` | 一个空元素：收起来的按钮放在这里。不写就放在第一个部分的前面 |

样式用 `[data-tight]`、`[data-unfold]`（收成的按钮）、`[data-unfolded]`（打开的部分）和 `[data-fold-close]`（返回按钮）来写。Esc 和手柄的返回键会先关掉打开的部分。

它不会缩小字。每个部分都收起来还是放不下时，画面仍然可以滚动；单独一页太长时也一样，那就把它再分小一点。

不用 `Shell` 的游戏可以自己建：`const fit = new Fit(panel)`。它有 `show(part)`、`close()`（没有打开的部分时返回假）和 `stop()`。

### 刘海和圆角

`Shell` 和 `Fit` 会放进一份最基本的样式：带 `data-fit` 的画面铺满窗口、内容居中、避开手机的刘海。它的优先级最低，你写的 CSS 都能盖过它。贴着屏幕边的其他东西，用 `--safe-t`、`--safe-r`、`--safe-b`、`--safe-l` 避开刘海，网页上要写 `viewport-fit=cover`：

```css
#hud { position: fixed; top: calc(12px + var(--safe-t)); right: calc(12px + var(--safe-r)); }
```

## 更多设置

第三个参数里都是可以不写的：

<!-- given: import { Shell } from 'syndroo'; declare const title: HTMLElement, paused: HTMLElement, done: HTMLElement, upgrade: HTMLElement, settings: HTMLElement; declare const friends: number; declare function hum(on: boolean): void; -->
```ts
const shell = new Shell({ title, paused, done, upgrade }, {}, {
  during: ['upgrade'],                                  // 一局当中的画面，能暂停，继续时回到它
  front: () => (settings.hidden ? null : settings),     // 盖在最前面的面板，没有就是 null
  back: () => { settings.hidden = true; },              // 在它上面按 Esc 或返回键
  alone: () => friends === 0,                           // 有朋友一起玩时返回假
  change: (now, was) => hum(now === 'play'),            // 每次换画面
  hints: (device) => console.log(device),               // 换了设备或改了键
});
```

- 标题、暂停和结束画面 30 秒没人碰，会少画一些来省电，见[省电](rules.md#省电)。标题后面的动画一定要很顺的话，写 `picture.doze = 0`。
- `alone` 返回假时，切走不会自动暂停。玩家还能自己打开暂停画面，但 `going` 仍是真，因为别人还在玩。
- `front` 打开时，游戏收不到操作，暂停键也不管用。规则照样走，想停就先调用 `pause`。
- `first` 是一开始显示的画面，例如 `loading`，不写就是 `title`。
- `thumbs`、`save`、`names`、`more` 和 [`Controls`](controls.md) 的一样。
- 和 [`Input`](page.md#input) 一起用时，要在它的 `attach` 之前建好 `Shell`；有 `Typing` 时，先建 `Typing`。
- 网页还开着而游戏结束时，调用 `close`。

在 Chrome 和 Safari 里用真的按键、模拟的触屏和模拟的手柄测过，也在手机模拟器和一部真 iPhone 上试过切走再回来。真的安卓手机和真手柄还没有试过。
