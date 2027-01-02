# 声音

音效由引擎现场合成，没有文件要下载。一个声音就是一行数字。

::demo sound 点一下听听看，源码里就是这四个声音的全部内容

## Synth

```ts
import { Synth } from 'syndroo';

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
- 静音就是 `sound.muted = true`。让玩家自己调音量，用 [Settings](settings.md)。
- 游戏结束而网页还开着时调用 `close`。
- 安静 20 秒后声卡自己休息，省电。下一个声音会叫醒它，可能晚一点点出来，但不会丢。`Clips` 和 `Stereo` 也一样。切走时马上休息；切走以后才放的声音，例如“轮到你了”，会放完。
- 波形有 `sine`（圆润）、`triangle`（柔和）、`square`（游戏机味）、`sawtooth`（刺耳）。频率不能写 0。

## Clips

台球相碰、脚步、关门这类真实的声音，用录音比用合成的像。`Clips` 播放短录音，用法和 `Synth` 一样。

```ts
import { Clips } from 'syndroo';

const real = new Clips({ hit: 'data:audio/wav;base64,…', rail: ['rail-1.wav', 'rail-2.wav'] });
addEventListener('pointerdown', () => real.wake());
real.play('hit', 0.3);        // 轻轻一碰
real.play('rail', 1, 0.9);    // 慢一点、低一点
```

- 第一次 `wake` 才去读录音，读完之前 `play` 什么都不做。想在开局前就读好，用 [Assets](assets.md)。
- 一个声音给几段录音时，每次随机挑一段。每次的高低也略有不同，听起来不像复读。
- 声音越轻，高音越少，和真东西一样。
- 用 WAV。MP3 开头带一小段空白，会晚半拍。

## Stereo

要靠耳朵找人的游戏用它。声音表的写法一样，只是每个声音都要写成列表。

::demo stereo 戴上耳机，点一下画面再拖动黄点；右边的墙后面声音会变闷

<!-- given: declare const stereo: import('syndroo').Stereo<'step'>; -->
```ts
// 名字，多响，左右（-1 到 1），隔着墙吗，音高
stereo.play('step', 0.7, -0.5, false, 1.1);
```

远近怎么变成响度、有没有墙挡着，由游戏算好交给它。[Grid 的 `clear`](grid.md#看和打) 能判断有没有墙。静音用 `stereo.mute(true)`。

声音也可以是录音，或者好几段录音，每次随机放一段：把音符列表换成地址就行，`data:audio/mpeg;base64,…` 也可以。世界很大时，用 `hear` 说明声音是怎么传过来的：

<!-- given: declare const stereo: import('syndroo').Stereo<'cannon'>, metres: number; -->
```ts
// 从远处来：更轻、更闷，还会晚到，因为声音一秒走 340 米
stereo.hear('cannon', { loud: 1 / (1 + metres / 300), side: 0.4, dull: 12000 * Math.exp(-metres / 900) + 300, wait: metres / 340 });
```

## Music

游戏的背景音乐：一次放一首，不停循环，换曲子时前一首淡出、后一首淡入。

::demo music 点 calm 或 chase 开始，两首之间会慢慢换过去。两首都是现场合成的

```ts
import { Music } from 'syndroo';

const music = new Music({
  title: 'title.wav',
  // 前 4 秒是前奏，只放一次，之后只循环 4 到 20 秒
  fight: { file: 'fight.wav', from: 4, to: 20 },
}, 0.5);                      // 音量，0 到 1

addEventListener('pointerdown', () => music.wake());
addEventListener('keydown', () => music.wake());
music.play('title');          // 第一次按下时开始
music.play('fight', 2);       // 用 2 秒换过去
music.stop(3);                // 用 3 秒淡出
```

- 同一首再 `play` 一次不会从头来，所以每帧都调用也行。`now` 是现在这一首的名字。
- **切走标签页时自己停下**，回来从原处接着放。游戏暂停时用 `music.hold(true)`，继续时用 `music.hold(false)`。
- `volume` 可以随时改，会平滑地变过去，和音效互不影响。静音是 `music.muted = true`。
- 录音第一次要放时才读，读完之前上一首继续放。读不到就没有音乐，游戏照常。也可以直接给加载好的 `AudioBuffer`。
- 循环的录音最好用 WAV。MP3 首尾带一小段空白，接头处可能听得出来，可以用 `from` 和 `to` 避开。
- 录音解开后很占内存，一分钟的立体声大约 20 MB，曲子别太长。
- 游戏结束而网页还开着时调用 `close`。

曲子也可以现场合成，不用文件。`secs` 是一拍几秒，`beat` 给出第几拍响哪些音，写法和 `Synth` 一样：

```ts
import { Music } from 'syndroo';

const bass = [110, 110, 131, 98];
const music = new Music({
  walk: { secs: 0.5, beat: (n) => [
    ['triangle', bass[n % 4], bass[n % 4], 0.45, 0.4],
    ['hiss', 6000, 3000, 0.05, 0.1, 0.25],   // 晚四分之一秒，落在两拍中间
  ] },
  // 风声、人群声这类一直响着的声音：自己接好，再交回怎么停
  wind: (out) => {
    const o = out.context.createOscillator();
    o.frequency.value = 90;
    o.connect(out);
    o.start();
    return () => o.stop();
  },
});
```

`beat` 会提前半秒左右被问到。要让音乐跟着游戏变，在里面看游戏的状态就行，比如敌人多时多加一层鼓。
