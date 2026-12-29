# 声音

音效由引擎现场合成，没有文件要下载。一个声音就是一行数字。

::demo sound 点一下听听看，源码里就是这四个声音的全部内容

## Synth

```ts
import { Synth } from 'browsiegine';

const sound = new Synth({
  //     波形      从多少赫兹  到多少  几秒   多响
  jump: ['square', 220, 620, 0.16, 0.08],
  //     先后两个音，最后的数字是晚几秒开始
  coin: [['triangle', 880, 880, 0.08, 0.2], ['triangle', 1320, 1320, 0.22, 0.2, 0.08]],
  //     hiss 是气流声，高于这么多赫兹的部分会被滤掉
  bang: ['hiss', 4000, 120, 0.45, 0.5],
});

addEventListener('pointerdown', () => sound.wake());
sound.play('jump');
sound.play('coin', 0.4);   // 小声一点，给别人发出的声音用
```

- **浏览器只许在按下时开始出声。** 在点击、触摸或按键的处理里调用 `wake`，多调用几次没关系。在那之前 `play` 什么都不做。
- 同一个声音在 0.045 秒内只响一次，所以一枪打中十个敌人也不会炸耳朵。第二个参数能改这个间隔。
- 静音就是 `sound.muted = true`。
- 游戏结束而网页还开着时调用 `close`。
- 波形有 `sine`（圆润）、`triangle`（柔和）、`square`（游戏机味）、`sawtooth`（刺耳）。频率不能写 0。

## Stereo

要靠耳朵找人的游戏用它。声音表的写法一样，只是每个声音都要写成列表。

::demo stereo 戴上耳机，点一下画面再拖动黄点；右边的墙后面声音会变闷

<!-- given: declare const stereo: import('browsiegine').Stereo<'step'>; -->
```ts
// 名字，多响，左右（-1 到 1），隔着墙吗，音高
stereo.play('step', 0.7, -0.5, false, 1.1);
```

远近怎么变成响度、有没有墙挡着，由游戏算好交给它。[Grid 的 `clear`](grid.md#看和打) 能判断有没有墙。静音用 `stereo.mute(true)`。

声音也可以是录音，或者好几段录音，每次随机放一段：把音符列表换成地址就行，`data:audio/mpeg;base64,…` 也可以。世界很大时，用 `hear` 说明声音是怎么传过来的：

<!-- given: declare const stereo: import('browsiegine').Stereo<'cannon'>, metres: number; -->
```ts
// 从远处来：更轻、更闷，还会晚到，因为声音一秒走 340 米
stereo.hear('cannon', { loud: 1 / (1 + metres / 300), side: 0.4, dull: 12000 * Math.exp(-metres / 900) + 300, wait: metres / 340 });
```
