# 操作

`Controls` 把键盘、鼠标、触屏和手柄合成一套动作：游戏只写一次“跳”“开火”“移动”，玩家用哪种设备都行。只想单独用其中一种，也可以直接用 [`Keys`](#keys)、[`Thumbs`](#thumbs) 和 [`Pad`](#pad)。

::demo controls 用键盘、两个拇指或手柄都能玩，可以连跳两次；点“设置”能改键，刷新后还在

## Controls

<!-- given: declare const thumbs: import('syndroo').Thumbs<any>; declare function pause(): void; -->
```ts
import { Controls } from 'syndroo';

let playing = true;
const controls = new Controls({
  jump: { keys: ['Space'], pad: ['south'] },
  fire: { keys: ['KeyJ', 'Mouse0'], pad: ['r2'] },
  pause: { keys: ['KeyP'], pad: ['menu'], run: () => pause() },   // 命令：按下就执行
}, {
  on: () => playing,               // 现在要不要听玩家的
  thumbs,                          // 触屏，见下面的 Thumbs；不做触屏就不写
  save: 'my-game.controls',        // 玩家改过的键存在哪个名字下
  change: (lost) => {              // 换了设备或改了键，该更新提示了
    document.body.dataset.device = controls.device;
    controls.caps();
    if (lost) pause();             // 正在用的手柄断开了
  },
});

function frame(): void {
  controls.read();                 // 每一帧开头读一次
}
function step(): void {
  const { x, y } = controls.move;  // 想往哪走，长度 0 到 1，向下为正
  const jump = controls.hit('jump');    // 只在按下后的那一步是真
  const fire = controls.down('fire');   // 一直按着就一直是真
  controls.flush();                // 每一步读完后调用
}
```

- 移动不用写：WASD、方向键、十字键、左摇杆和左手拇指都会变成 `move`。它们就是 `up` `down` `left` `right` 四个动作，写上同名的动作就能换掉，写 `{}` 就是不要。别的动作用了 W，W 就不再管移动。
- 同时往两个方向走不会更快：斜着走时 `x` 和 `y` 各约 0.7。只看左右的游戏，把 `up` 和 `down` 写成 `{}`。
- `aim` 是右摇杆，或者按钮以外的右手拇指。
- 触屏按钮的 `data-b` 写动作的名字，例如 `data-b="jump"`。
- 键盘写 [`KeyboardEvent.code`](https://developer.mozilla.org/docs/Web/API/KeyboardEvent/code)，鼠标写 `Mouse0`（左键）、`Mouse1`（中键）、`Mouse2`（右键），手柄写[按位置起的名字](#pad)。
- 带 `run` 的是命令，`on` 返回假时也会执行，适合暂停和静音。
- `on` 变成假时，按着的都会自动松开，回来后要重新按。
- 菜单用 `new Menu(controls.pad, …)`，见 [`Menu`](#menu)。
- `Thumbs` 交给 `Controls` 后，不要再自己调用它的 `take`。`turned`、`poked` 这些照常能用。

### 按钮提示

`device` 是玩家现在用的：`keys`（键盘和鼠标）、`touch` 或 `pad`。玩家一换设备，`change` 就会运行。

网页里写 `<kbd data-act="jump"></kbd>`，`caps()` 会填上现在该按的键：键盘上是 Space，Xbox 手柄上是 A，PlayStation 手柄上是 ✕。`data-act="move"` 是移动。一整句话用 `fill('按 {jump} 跳')`。用触屏时填的是空的，因为按钮自己就写着字。

想换个说法，在第二个参数里写 `names: { Space: '空格', Mouse0: '左键' }`。

### 玩家自己改键

<!-- given: declare const controls: import('syndroo').Controls<'jump'>; declare const button: HTMLElement; -->
```ts
button.onclick = async () => {
  button.textContent = '按一个键……';
  await controls.ask('jump');              // 等玩家按下新的键或手柄按钮
  button.textContent = controls.cap('jump');
};
```

- 新的键要是别的动作在用，两个动作就对调。
- 按 Esc 不改，这时得到假；`cancel()` 也一样。
- 键盘和手柄各改各的，按的是哪种就改哪种。鼠标按钮和触屏按钮不能改。
- `cap('jump', 'keys')` 和 `cap('jump', 'pad')` 分别给出两种设备上的名字，适合设置页。
- `ask('jump', 'pad')` 只等手柄，`ask('jump', 'keys')` 只等键盘。
- `suggest({ left: 'KeyJ' })` 换掉一开始的键，例如玩家给所有游戏统一设好的。玩家在这个游戏里改过的优先。
- 改过以后，这个动作原来的键都不再管用，第二个键（例如方向键）也一样。提示里要写两个键时，先用 `keys('left')` 看看它们还在不在。
- `reset()` 恢复成一开始的。
- 让玩家查看和改掉所有按键的一页，现成的有 [`Guide`](guide.md)。整个设置页可以交给 [`Settings`](settings.md)。
- 写了 `save` 就会记住。这个名字发布后不要改。

### 滑动

手机上没有按键的游戏，例如 2048 或跑酷，滑一下就是一个动作。用 `swipe` 说在哪个元素上滑：

<!-- given: import { Controls } from 'syndroo'; declare const board: HTMLElement; -->
```ts
const controls = new Controls({
  jump: { keys: ['Space'], pad: ['south'], swipe: 'up' },   // 往上滑也是跳
}, { on: () => true, swipe: board });
```

- 没有别的动作要的方向，就是 `left`、`right`、`up`、`down`，键盘、手柄和滑动读起来一样：`controls.hit('left')`。
- 方向一清楚就算，不等松手。每滑一次算一次，不会一直按着。
- 写了 `swipe` 的动作，触屏上的提示是箭头，例如 ↑。
- 同一块地方不要又放 `Thumbs` 又写 `swipe`，左手拇指推摇杆也会被当成滑动。
- 点、双击和长按写 `touch`，见[手机上的各种操作](touch.md#当成动作)。
- 菜单、关卡一页页翻，用 [`Pager`](pager.md)，页面会跟着手指走。

### 震动

`controls.rumble(0.5, 0.1)` 让手柄用一半的力震 0.1 秒；用触屏时震手机。不是每个手柄和浏览器都行，iPhone 上的网页不能震，所以别只靠它告诉玩家什么。

### 别的来源

`more` 接上其他能指方向的东西，例如手机的倾斜，或者 [`Input`](page.md#input) 的摇杆。给出长度 0 到 1 的方向，没有就给 `null`：

<!-- given: import { Controls, Input } from 'syndroo'; declare const input: Input; -->
```ts
const controls = new Controls({ jump: { keys: ['Space'] } }, {
  on: () => true,
  more: { move: () => input.push() },
});
input.attach();   // 在建好 Controls 之后
```

`more` 里的 `acts` 给出现在按着的动作名，按钮就能从别处来，例如[另一部手机](remote.md)：`acts: () => remote.take()`。

### 哪些设备能用

- 键盘、鼠标、触屏，以及浏览器认得的手柄，见[浏览器的限制](#浏览器的限制)。
- 把自己当成键盘或标准手柄的设备也能用，很多街机摇杆是这样。电视遥控器的方向键和确定键，如果电视的浏览器当成方向键和 `Enter` 发给网页，也能绑定。这两种没有用真机试过。
- 方向盘和不标准的手柄还不行。

## Keys

只读键盘。游戏跑在别人的网页上时换成 [`Input`](page.md#input)，它会挡住网页，不让网页也收到这些操作；触屏也一样。

把按键映射成动作，规则只认动作。按键名是 [`KeyboardEvent.code`](https://developer.mozilla.org/docs/Web/API/KeyboardEvent/code)，按位置算，所以换了键盘布局 WASD 还是那四个位置。

```ts
import { Keys } from 'syndroo';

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
import { onPress } from 'syndroo';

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
import { Thumbs } from 'syndroo';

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
import { Pad } from 'syndroo';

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

<!-- given: import type { Chat } from 'syndroo/lan'; declare const chat: Chat, playing: boolean; -->
```ts
import { Typing } from 'syndroo';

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
- 在 Chrome、Safari 和手机模拟器里测过，也在一部真 iPhone 上打过英文。真 iPhone 的中文、日文输入法和真的安卓手机还没有试过。

## Menu

用手柄操作普通网页按钮做的菜单。十字键或左摇杆移动焦点，确定键点下去，右摇杆滚动。按钮不用改，原来的 `click` 照样触发。

<!-- given: import { Pad } from 'syndroo'; declare const pad: Pad; declare const panel: HTMLElement; declare function resume(): void; -->
```ts
import { Menu } from 'syndroo';

const menu = new Menu(pad, () => (panel.hidden ? null : panel), resume);

function frame(dt: number): void {
  pad.read();
  menu.read(dt);
}
```

- 第二个参数给出现在打开的面板，没有就给 `null`。面板外面的按钮永远碰不到。
- 第三个参数是按返回键做什么。
- 焦点在滑块或下拉框上时，左右是改它的值。
- 键盘方向键、快捷键和 Esc 交给 [`Shortcuts`](shortcuts.md#不用-shell)。
- 打开面板时，焦点落在游戏自己放好的地方，没有就找带 `data-first` 的，再没有就是第一个。这时按的第一下只用来显示焦点在哪。
- 焦点的样子要自己写，例如 `.gamepad button:focus { outline: 3px solid #fff }`。

不用网页按钮画的菜单、格子上的光标，用 `new Nudges(pad)`：每帧 `read(dt)` 给出这一下往哪走，按住会连着走，没有就是 `null`。 `ahead(elements, from, way)` 从一组元素里挑出那个方向上最近的一个。
