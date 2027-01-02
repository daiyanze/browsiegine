# 操作说明

玩到一半忘了哪个键是什么，该有个地方能查。`Guide` 是现成的一页：列出这款游戏的操作和现在的按键，换设备、改键后马上更新，觉得哪个键不顺手，当场就能换。

::demo guide 按 O 打开操作说明，点一个键把它换掉；接上手柄或用触屏，说明会跟着变

## Guide

<!-- given: declare const title: HTMLElement, paused: HTMLElement, done: HTMLElement; -->
```ts
import { Guide, Shell } from 'syndroo';

const guide = new Guide({
  rows: (device) => [                      // 每一行：做什么，用哪些动作的键
    { what: '走', acts: 'move', says: device === 'touch' ? '左手拇指' : undefined },
    { what: '跳', acts: 'jump' },
    { what: '瞄准', says: { keys: '鼠标', pad: '{rstick}', touch: '右手拖动' }[device] },
    { what: '暂停', acts: 'pause' },
  ],
  words: () => ({ title: '操作', close: '好了', reset: '恢复默认', change: '点一下按键就能换', press: '按新的键，Esc 不换', open: '打开这一页' }),
});
const shell = new Shell({ title, paused, done }, { jump: { keys: ['Space'], pad: ['south'] } }, {
  save: 'my-game.keys',                    // 改过的键记在这里
  front: () => guide.front,                // 盖在最前面
  back: () => guide.close(),               // Esc 和手柄的返回键关掉它
});
guide.attach(shell);
```

标题页和暂停页各放一个按钮，字会自己填上：

```html
<button data-guide-open></button>
```

### 怎么打开

| 用什么 | 怎么打开 |
|---|---|
| 键盘 | 随时按 O，对局会先暂停，关掉后接着玩 |
| 手柄 | 在标题页或暂停页按上面那个键（Xbox 的 Y，PlayStation 的 △）。对局里这个键归游戏 |
| 鼠标、触屏 | 点带 `data-guide-open` 的按钮 |

- 同样的键，或者 Esc、手柄的返回键，会关掉它。
- 游戏自己用了 O 时，O 归游戏，只能用按钮打开；也可以写 `key: 'KeyU'` 换一个。
- 和朋友联机时，`Shell` 的 `alone` 返回假，打开说明不会让整局停下。

### 每一行写什么

- `acts` 是 [`Controls`](controls.md) 里的动作名，一个或几个。每个动作是一个能点的键，点了就等玩家按新的。`move` 是四个方向；用手柄时它是左摇杆，不能换。
- `says` 是不归 `Controls` 管的东西，例如鼠标和手势，写在键的前面，不能换。用手柄时可以写 `{rstick}` 这样的[按钮名](controls.md#屏幕上的提示)。
- 触屏上没有写 `says` 时，用 `data-b` 是这个动作的按钮上的字。两样都没有，这一行就不出现。
- `rows` 会收到现在的设备，所以三种设备可以写得完全不同。
- 新的键原来有别的用处时，两个动作对调。鼠标按钮一直有效，另选的键加在它前面。

`rows` 和 `words` 每次都会重新问，写成跟着语言变的就行。换了语言后调用一次 `guide.show()`。

### 别的选项

| 名字 | 做什么 |
|---|---|
| `when` | 返回假时打不开 |
| `stop` | 打开之前做什么，返回关掉之后做什么。有 `Shell` 时默认就是暂停和继续 |
| `resetKey`、`resetPad` | “恢复默认”按钮的快捷键，见[菜单的快捷键](shortcuts.md)。打开说明的按钮写上 `data-hot-act="guide"`，它的键就和别的按钮一样显示 |
| `change` | 玩家换了键之后 |
| `open()`、`close()`、`front` | 打开、关掉，以及开着时的那一页（没开就是 `null`） |
| `detach()` | 网页还开着而游戏结束时调用 |

不用 `Shell` 也行，写 `guide.attach(controls)`，再自己做四件事：`Controls` 的 `on` 在 `guide.front` 开着时返回假，把 `guide.front` 交给 [`Menu`](controls.md#menu)，在 `stop` 里暂停，按 Esc 时调用 `guide.close()`。

### 样子

这一页自带样式，你写的 CSS 都比它优先。只想换颜色和字的大小，设这几个变量：

```css
[data-guide] { --guide-back: #1b2438; --guide-ink: #fff; --guide-key: #ffffff26; --guide-on: #ffd23d; --guide-size: 16px; }
```

内容放不下时可以滑动，“好了”一直看得见。

已经有[设置页](settings.md)的游戏，改键放在这一页就够了，设置页里可以不再列按键。

在 Chrome 里用真的按键和鼠标、模拟的触屏和手柄测过，真手机和真手柄还没有试过。
