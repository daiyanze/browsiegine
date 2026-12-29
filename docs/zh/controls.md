# 操作

游戏在你自己的网页上时，用 `Keys` 读键盘，用 `Thumbs` 读触屏。游戏跑在别人的网页上时，两样都换成 [`Input`](page.md#input)，它会挡住网页，不让网页也收到这些操作。

::demo controls 电脑上用 A D 和空格，可以连跳两次；手机上用两个拇指

## Keys

把按键映射成动作，规则只认动作。按键名是 [`KeyboardEvent.code`](https://developer.mozilla.org/docs/Web/API/KeyboardEvent/code)，按位置算，所以换了键盘布局 WASD 还是那四个位置。

```ts
import { Keys } from 'browsiegine';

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
import { onPress } from 'browsiegine';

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
import { Thumbs } from 'browsiegine';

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
