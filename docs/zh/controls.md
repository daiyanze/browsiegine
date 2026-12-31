# 操作

游戏在你自己的网页上时，用 `Keys` 读键盘，用 `Thumbs` 读触屏，用 [`Pad`](#pad) 读手柄。游戏跑在别人的网页上时，前两样都换成 [`Input`](page.md#input)，它会挡住网页，不让网页也收到这些操作。

::demo controls 电脑上用 A D 和空格，可以连跳两次；手机上用两个拇指

## Keys

把按键映射成动作，规则只认动作。按键名是 [`KeyboardEvent.code`](https://developer.mozilla.org/docs/Web/API/KeyboardEvent/code)，按位置算，所以换了键盘布局 WASD 还是那四个位置。

```ts
import { Keys } from '@syndroo/engine';

let playing = true;
const keys = new Keys({ KeyA: 'left', KeyD: 'right', Space: 'jump' }, () => playing);

function step(): void {
  const side = keys.axis('left', 'right');   // -1、0 或 1，同时按就听后按的
  const jump = keys.hit('jump');             // 只在按下后的那一步是真
  const hold = keys.down('jump');            // 一直按着就一直是真
  keys.flush();                              // 每一步读完后调用
}
```

- 两帧之间按下又松开的键也算数，不会漏掉。
- `flush` 要在每一步的最后调用，不调用的话 `hit` 会一直是真。
- 第二个参数说现在要不要管键盘。返回假时，按键照常留给网页。
- 切换到菜单时调用 `clear`，免得有键一直“按着”。

暂停、静音这类命令不属于规则，用 `onPress`：

<!-- given: declare function pause(): void; -->
```ts
import { onPress } from '@syndroo/engine';

onPress((e) => { if (e.code === 'KeyP') pause(); });
```

## Thumbs

左手拇指落在哪，摇杆就从哪开始；右手有几个按钮，能从一个滑到另一个。页面上要有这些元素，样子由你的 CSS 决定，按着的按钮和正在用的摇杆会加上 `on` 这个类：

```html
<div id="pad">
  <div id="stick"><i></i></div>
  <button data-b="jump">跳</button>
  <button data-b="fire">打</button>
</div>
```

<!-- given: declare const sound: { wake(): void }; -->
```ts
import { Thumbs } from '@syndroo/engine';

const thumbs = new Thumbs<'jump' | 'fire'>(
  document.querySelector('#pad')!, document.querySelector('#stick')!,
  () => sound.wake(),   // 手机只许在触摸里开始出声
);

function step(): void {
  const stick = thumbs.pulled;      // { dx, dy }，最多 46 个像素；没碰就是 null
  const buttons = thumbs.take();    // 现在按着的，和刚才点过的
  if (buttons.has('fire')) { /* … */ }
}
```

`#pad` 要盖住整个可以碰的区域，并写上 `touch-action: none`。

有些游戏的右手还要转视角或瞄准，按钮以外的右半边就是给它的：

| 名字 | 给什么 |
|---|---|
| `turned()` | 上次读过以后右手划了多远，用来转视角 |
| `aimed` | 把右手当第二个摇杆，用法和 `pulled` 一样 |
| `poked()` | 右手是不是轻点了一下 |
| `landed()` | 右手是不是刚落下 |
| `side` | 左手占屏幕多宽，默认 0.55，随时能改 |

按钮上写 `data-look`，按着它的手指也能同时转视角。

## Pad

手柄。用法和 `Keys` 一样，也是把按钮映射成动作；另外多了两根摇杆。

::demo pad 接上手柄，按一下任意键，提示就会换成手柄的；没有手柄也能用键盘玩

```ts
import { Pad } from '@syndroo/engine';

let playing = true;
const pad = new Pad({ south: 'jump', r2: 'fire' }, () => playing, (lost) => {
  document.body.classList.toggle('gamepad', pad.active);   // 换提示
  pad.caps();
  if (lost) playing = false;                               // 手柄断开了，该暂停
});

function frame(): void {
  pad.read();                                // 每一帧开头读一次
  if (pad.pressed('menu')) playing = !playing;
}
function step(): void {
  const { x, y } = pad.left;                 // 左摇杆，长度 0 到 1，向下为正
  const jump = pad.hit('jump');              // 和 Keys 一样
  const fire = pad.down('fire');
  pad.flush();                               // 每一步读完后调用
}
```

- 按钮按位置起名，因为各家印的字不一样：`south` 在 Xbox 上是 A，在 PlayStation 上是 ✕，在 Switch 上是 B。
- `read` 每帧一次，`flush` 每步一次。这一帧没有走步时，按过的键会留到下一步，不会漏。
- `pressed` 不管游戏在不在进行，适合暂停这类命令。`pull('r2')` 是扳机扣了多深。
- 摇杆中间的一小圈不算数，手放开时人不会自己走。
- `active` 说玩家现在用的是不是手柄。碰一下键盘、鼠标或屏幕就变成假，再按手柄又变成真。
- 和 [`Input`](page.md#input) 一起用时，要在 `attach` 之前建好 `Pad`；退出时调用 `close`。

按钮的位置和名字：

| 名字 | Xbox | PlayStation | Switch |
|---|---|---|---|
| `south` `east` `west` `north` | A B X Y | ✕ ○ □ △ | B A Y X |
| `l1` `r1` | LB RB | L1 R1 | L R |
| `l2` `r2` | LT RT | L2 R2 | ZL ZR |
| `view` `menu` | ⧉ ☰ | Create、Options | − + |
| `l3` `r3` | 按下摇杆 | 按下摇杆 | 按下摇杆 |
| `up` `down` `left` `right` | 十字键 | 十字键 | 十字键 |

### 屏幕上的提示

`cap('south')` 给出这个手柄上印的字。写在网页里更省事：给元素加上 `data-cap="south"`，调用 `caps()` 就全部填好。一整句话用 `fill('按 {south} 跳')`。除了按钮，还能写 `lstick`、`rstick`、`cross`，以及 `yes` 和 `no`（确定和返回，Switch 上这两个键和别家相反）。

### 浏览器的限制

- 网页打开后，要先按一下手柄，浏览器才会告诉网页有手柄。
- 只认浏览器认得的手柄（`mapping` 是 `standard`）。别的手柄按钮位置不定，会被忽略。安卓上 `mapping` 是空的也认，只要至少有 16 个按钮和 4 个轴：Chrome 已经按标准顺序排好，只是没有标明。
- 只有 https 和本机的网页能保证读到手柄。放在别的网站的内嵌框里时，框上最好写 `allow="gamepad"`。

## Typing

游戏里打字用的输入框，比如发[聊天](lan.md#文字聊天)。输入框是你自己网页上的，`Typing` 管它什么时候出现、按键归谁。

```html
<form id="chat"><input maxlength="120" aria-label="聊天"><button>发送</button></form>
<button id="write">聊天</button>
```

<!-- given: import type { Chat } from '@syndroo/engine/lan'; declare const chat: Chat, playing: boolean; -->
```ts
import { Typing } from '@syndroo/engine';

const typing = new Typing(document.querySelector<HTMLInputElement>('#chat input')!, {
  on: () => playing,                            // 现在能不能用回车打开
  say: (text) => chat.say(text) !== 'soon',     // 返回 false 就留在输入框里
});
document.querySelector<HTMLElement>('#write')!.onclick = () => typing.open();
```

- 电脑上按回车打开，再按一次发送并收起；`Esc` 或点别处收起，打了一半的字还在。
- 打字时游戏收不到按键，正按着的键会先松开，角色不会一直走。`Keys` 和 `Input` 都不用另外处理。
- 中文、日文输入法里按回车选字，不会误发。
- 手机上没有回车可按，给一个按钮调用 `open`。要在点击里调用，否则键盘不会弹出来。
- 输入框放在 `form` 里时，整个 `form` 一起显示和隐藏。点里面别的按钮，手机键盘不会收起。
- 手机键盘会挡住屏幕下半部分，输入框放在上面。字不要小于 16 像素，否则 iPhone 会放大网页。
- 和 `Input` 一起用时，要在它的 `attach` 之前建。
- 只在 Chrome 里测过，iPhone 和真手机的键盘还没有试过。

## Menu

用手柄操作普通网页按钮做的菜单。十字键或左摇杆移动焦点，确定键点下去，右摇杆滚动。按钮不用改，原来的 `click` 照样触发。

<!-- given: import { Pad } from '@syndroo/engine'; declare const pad: Pad; declare const panel: HTMLElement; declare function resume(): void; -->
```ts
import { Menu } from '@syndroo/engine';

const menu = new Menu(pad, () => (panel.hidden ? null : panel), resume);

function frame(dt: number): void {
  pad.read();
  menu.read(dt);
}
```

- 第二个参数给出现在打开的面板，没有就给 `null`。面板外面的按钮永远碰不到。
- 第三个参数是按返回键做什么。
- 打开面板时，焦点落在游戏自己放好的地方，没有就找带 `data-first` 的，再没有就是第一个。这时按的第一下只用来显示焦点在哪。
- 焦点的样子要自己写，例如 `.gamepad button:focus { outline: 3px solid #fff }`。

不用网页按钮画的菜单、格子上的光标，用 `new Nudges(pad)`：每帧 `read(dt)` 给出这一下往哪走，按住会连着走，没有就是 `null`。 `ahead(elements, from, way)` 从一组元素里挑出那个方向上最近的一个。
