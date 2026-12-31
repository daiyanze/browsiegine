# 设置

音量、静音、震动、语言、省电和改键，几乎每个游戏都要有。`Settings` 负责记住玩家选了什么、让声音和按键跟着变，并让设置页上的按钮能用。设置页长什么样，还是由你的网页和 CSS 决定。

::demo settings 打开“设置”，调音量、换语言，或者给“跳”换一个键；刷新后都还在

## Settings

<!-- given: import { Music, Synth } from 'syndroo'; declare const sound: Synth<'click'>, music: Music<'title'>; declare const title: HTMLElement, paused: HTMLElement, done: HTMLElement, panel: HTMLElement, gear: HTMLElement; declare function speak(): void; -->
```ts
import { Settings, Shell } from 'syndroo';

const settings = new Settings('my-game.settings', {   // 存在哪个名字下
  sounds: [sound],                 // 跟“音效”走的：Synth、Clips、Stereo
  music: [music],                  // 跟“音乐”走的：Music
  langs: ['zh', 'en'],             // 游戏会的语言
  usual: { music: 0.5 },           // 一开始的值，不写就是最响
  change: (what) => {
    if (what === 'lang') speak();                   // 换了语言，重写文字
    if (what === 'sound') sound.play('click');      // 让玩家听听现在多响
  },
});

const shell = new Shell({ title, paused, done }, { jump: { keys: ['Space'], pad: ['south'] } }, {
  save: 'my-game.keys',            // 改过的键另存一个名字
  front: () => settings.front,     // 设置页盖在最前面
  back: () => settings.close(),    // Esc 和手柄的返回键关掉它
});
settings.attach(panel, shell.controls);
gear.onclick = () => settings.open();
```

- 设置页从标题或暂停画面打开。玩到一半想打开，先调用 `shell.pause()`。
- 打开时焦点进到设置页里，关掉后回到原来的按钮。
- 不用 `Shell` 也行，把 [`Controls`](controls.md) 交给 `attach`，再把 `settings.front` 交给 [`Menu`](controls.md#menu)。
- 两个存档名发布后都不要改，也不要和游戏自己的存档用同一个名字。

| 名字 | 做什么 |
|---|---|
| `sound`、`music` | 两种音量，0 到 1，读和改都行 |
| `muted` | 全部静音，音量的位置不变 |
| `rumble` | 要不要震动 |
| `fps`、`sharp` | 每秒最多画几次、画得多清晰，见[省电的两项](#省电的两项) |
| `lang` | 现在用哪种语言。玩家没选过时，用浏览器的语言里游戏会的第一种，都不会就用 `langs` 的第一种 |
| `loud('music')` | 最后该多响，0 到 1，给你自己做的声音用 |
| `open()`、`close()`、`front` | 打开、关掉设置页，以及现在开着的设置页（没开就是 `null`） |
| `reset()` | 音量、震动、省电的两项和按键恢复成一开始的，语言不变 |
| `show()` | 重新填一遍设置页。你往里面加了新东西时才要调用 |
| `detach()` | 网页还开着而游戏结束时调用 |

## 设置页怎么写

全是普通的按钮和滑块，写上几个属性就能用，鼠标、手指、键盘和手柄都行：

```html
<div id="settings" hidden>
  <p>音效 <button data-set="sound" data-by="-1">−</button> <span data-set="sound"></span> <button data-set="sound" data-by="1">+</button></p>
  <p>音乐 <input type="range" data-set="music" aria-label="音乐"></p>
  <p>静音 <input type="checkbox" data-set="muted" aria-label="静音"></p>
  <p data-if="rumble">震动 <button data-set="rumble">震动</button></p>
  <p data-if="lang">语言 <button data-set="lang" data-to="zh">中文</button> <button data-set="lang" data-to="en">English</button></p>
  <p data-if="keys">跳 <button data-ask="jump"></button> <button data-ask="jump" data-on="pad" data-if="pad"></button></p>
  <button data-do="reset">恢复默认</button> <button data-do="close">好了</button>
</div>
```

| 写什么 | 变成什么 |
|---|---|
| `data-set="sound"` 加 `data-by="1"` 或 `"-1"` | 按一下调一格，一格是十分之一；写在语言上就是换下一种 |
| `data-set="lang"` 加 `data-to="en"` | 按一下就选它，选中的带 `aria-pressed="true"` |
| `data-set="muted"` 写在按钮上 | 开关，开着时带 `aria-pressed="true"` |
| `data-set` 写在滑块、勾选框或语言的 `<select>` 上 | 直接能用。空的 `<select>` 会自己填上所有语言 |
| `data-set` 写在别的元素上 | 显示现在的值，例如 70%。CSS 里的 `--at` 是 0 到 1，可以拿来画进度条 |
| `data-ask="jump"` | 显示现在的键，按下后等玩家按新的键，等的时候带 `data-waiting` |
| `data-ask="jump"` 加 `data-on="pad"` | 同样，改的是手柄按钮 |
| `data-do="reset"`、`data-do="close"` | 恢复默认、关掉 |
| `data-if="rumble"` | 这个设置在这里没用时，整行藏起来 |
| `data-if="pad"` | 没有手柄时藏起来，适合改手柄按钮的那一格 |

- 手柄移动不了滑块，所以音量要用加减按钮，或者两样都放。
- 改键时按 Esc 或点别处就是不改；改手柄按钮时，按钮本身都算数，所以只有这两种办法。新的键原来有别的用处时，两个动作对调。
- 触屏没有键可改，`data-if="keys"` 的行会藏起来。只有能震动的触屏或接着手柄时，`data-if="rumble"` 才显示。
- 显示的文字想换成自己的，写 `say: (what, value) => …`，例如把静音显示成“开”和“关”。
- 音量是按耳朵听到的来的，调到一半时，声音的强度大约是四分之一。

## 省电的两项

`fps` 是每秒最多画几次，`sharp` 是每个 CSS 像素最多几个画布像素。玩家选了什么，`Settings` 就写进 [`picture`](rules.md#省电)，`Loop`、`fillWindow` 和 `Stage` 跟着变。玩家没选过时，和不用它一样。

```html
<p>帧率 <button data-set="fps" data-to="0">不限</button> <button data-set="fps" data-to="60">60</button></p>
<p data-if="sharp">清晰度 <button data-set="sharp" data-by="-1">−</button> <span data-set="sharp"></span> <button data-set="sharp" data-by="1">+</button></p>
```

- 能选的默认是每秒 30、60、不限（0），以及 1、1.5、2 倍。想换成别的，写 `fps: [60, 0]`、`sharp: [1.5, 2]`，从省到不省排。
- 和朋友联机时不限帧。
- 屏幕本来就没有更多像素时，`data-if="sharp"` 的行会藏起来。

## 音量和游戏自己的声音

`Settings` 改的是各个声音的 `level`，游戏自己的 `muted` 和 `volume` 不受影响，照常能用。比如打首领时把 `music.volume` 调小，玩家设的音量还是乘在上面。

你自己用 Web Audio 做的声音，在 `change` 里读 `settings.loud('sound')`。震动用 `controls.rumble` 或 `pad.rumble`，关掉震动后它们什么都不做。

## 很多游戏共用一套设置

游戏放在大厅或合集里时，外面的网页可以替所有游戏先定好：

<!-- given: import { Settings } from 'syndroo'; const settings = new Settings('my-game.settings', { langs: ['zh', 'en'] }); -->
```ts
settings.host({
  volume: 0.5,                 // 整个游戏的音量，乘在玩家自己设的上面
  muted: false,                // 真就是全部静音
  rumble: false,               // 假就是不许震
  fps: 60, sharp: 1.5,         // 上限，玩家在游戏里只能选得更省
  lang: 'en',                  // 定了语言，游戏里就不再让玩家选
  keys: { left: 'KeyJ' },      // 一开始的键，按动作的名字写
});
```

- 每一项都可以不写，不写就由玩家在游戏里定。每次调用都是完整的一份，外面一改就再调用一次。
- 这些不会存进游戏的存档，单独打开游戏时还是玩家原来的设置。
- 玩家在游戏里改过的键，比外面给的优先。“恢复默认”会回到外面给的键。
- 外面怎么把这些告诉游戏，由你决定，例如同一个网站的 `localStorage`，或 `postMessage`。

在 Chrome 和 Safari 里用真的按键和鼠标、模拟的触屏和手柄测过，真手机和真手柄还没有试过。
