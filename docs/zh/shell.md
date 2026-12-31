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
- 手柄的返回键：暂停时继续，结束时回标题。结束时按 Esc 不会关掉成绩。

## 跟着画面和设备换样子

`body` 上的 `data-screen` 是现在的画面，`data-device` 是玩家用的设备，CSS 直接用：

```css
body:not([data-screen=play]) #hud { display: none; }
body:not([data-device=touch]) #thumbs { display: none; }
[data-device=pad] button:focus { outline: 4px solid #fff; }
```

按键的名字写成 `<kbd data-act="jump"></kbd>`，会自动填上现在该按的键，见[按钮提示](controls.md#按钮提示)。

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

- `alone` 返回假时，切走不会自动暂停。玩家还能自己打开暂停画面，但 `going` 仍是真，因为别人还在玩。
- `front` 打开时，游戏收不到操作，暂停键也不管用。规则照样走，想停就先调用 `pause`。
- `first` 是一开始显示的画面，例如 `loading`，不写就是 `title`。
- `thumbs`、`save`、`names`、`more` 和 [`Controls`](controls.md) 的一样。
- 和 [`Input`](page.md#input) 一起用时，要在它的 `attach` 之前建好 `Shell`；有 `Typing` 时，先建 `Typing`。
- 网页还开着而游戏结束时，调用 `close`。

只在 Chrome 里用真的按键、模拟的触屏和模拟的手柄测过，Safari、真手机和真手柄还没有试过。
