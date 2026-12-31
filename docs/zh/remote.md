# 手机当手柄

电脑或电视显示画面，手机拿在手里挥、倾斜、按按钮。电脑上建一个 `Remotes`，手机打开同一个网页、建一个 `Handset`，扫码就连上。两样都从 `syndroo/lan` 引入，和[局域网联机](lan.md)一样直接相连，用同一个配对服务。

完整的例子是 [examples/swing](https://github.com/daiyanze/syndroo/tree/main/examples/swing)：拿手机当球拍打网球，会显示每一拍晚了多少毫秒，还能测方向认得准不准。

## 大屏幕这边

```ts
import { meet, qr, Remotes } from 'syndroo/lan';

const about = { game: 'mygame', version: 1, meet: meet('https://meet.example.com') };

const remotes = await Remotes.open({ ...about, most: 2 });     // 最多几部手机，默认 4
const cells = qr(`${location.href}#${remotes.code}`);          // 画出来给手机扫，四周留四格白边

remotes.on('come', (r) => console.log(`${r.id} 号手机来了`));
remotes.on('away', (r) => console.log(r.away ? '暂停' : '继续'));

function step(): void {
  for (const r of remotes.all) {
    const s = r.swung();                   // 挥了一下，没有就是 null
    if (s) console.log(s.x, s.y, s.speed, s.ago);
    if (r.hit('serve')) console.log('发球');
    r.flush();                             // 每一步最后
  }
}
```

每部手机是一个 `Remote`，读法和[手柄](controls.md#pad)差不多：

| 名字 | 给什么 |
|---|---|
| `id`、`name` | 第几部，从 0 开始；手机给自己起的名字 |
| `tilt`、`point`、`swung()`、`shaken()` | 和 [`Motion`](sense.md#motion) 里的一样 |
| `down(b)`、`hit(b)`、`flush()` | 按钮按着没有、刚按下没有。每一步最后调用 `flush` |
| `away` | 手机锁屏、切走或连不上了。这时什么都不算按着，位置还给它留着 |
| `ping` | 来回多少毫秒 |
| `rumble(秒)`、`say(data)` | 让手机震一下；给手机发游戏自己的消息，比如播放声音 |

只有一个玩家、已经用了 `Controls` 的游戏，接进去就行，规则不用改：

<!-- given: import type { Remote } from 'syndroo/lan'; declare const remote: Remote | null; -->
```ts
import { Controls } from 'syndroo';

const controls = new Controls({ jump: { keys: ['Space'], pad: ['south'] } }, {
  on: () => true,
  more: { move: () => remote?.tilt ?? null, acts: () => remote?.take() ?? [] },
});
```

这时不要再调用 `remote.flush`，`take` 已经包括了。

## 手机这边

```html
<button id="start">开始</button>
<button id="level">对准屏幕，按一下</button>
<button data-b="serve">发球</button>
```

<!-- given: import { meet } from 'syndroo/lan'; const about = { game: 'mygame', version: 1, meet: meet('https://meet.example.com') }; -->
```ts
import { Motion } from 'syndroo';
import { Handset } from 'syndroo/lan';

const motion = new Motion();
document.querySelector<HTMLElement>('#start')!.onclick = async () => {
  await motion.open();                     // 要放在最前面：iPhone 只在点击里问玩家
  const handset = await Handset.join(location.hash.slice(1), { ...about, motion });
  handset.buttons(document.body);          // 带 data-b 的都变成按钮
  handset.on('said', (data) => console.log(data));
  handset.on('ended', (how) => console.log(how));
};
document.querySelector<HTMLElement>('#level')!.onclick = () => motion.level();
```

- `motion.open` 没有成功时会抛出 `SenseError`，`join` 抛出 `LanError`。传感器打不开，也可以不给 `motion`，手机就只有按钮。
- 交给 `Handset` 以后，手机上的 `motion.swung` 和 `shaken` 由它来读，别再自己读。
- 自己画的按钮用 `handset.press(名字, 按下没有)`。
- `leave()` 退出，位置马上空出来。

## 和联机的关系

手机不是房间里的玩家：不占 `Room` 的座位，也不会当房主。同一台电脑可以又在房间里和别人联机、又接着自己的手机，两边各有各的码。

## 锁屏、切走和断线

- 连上以后手机会尽量不自动锁屏，要浏览器支持。
- 手机锁屏或切到别的应用，浏览器就不再给传感器数据。大屏幕这边 `away` 变成真，请暂停游戏。回到网页会自己接上，不用再点允许。
- 断开后两边会自己重连，位置默认保留 60 秒，用 `back` 改。刷新手机网页也能回到原来的位置，但要再点一次按钮打开传感器。
- 刷新大屏幕的网页，码不变，手机会自己找回来。
- `lock()` 之后新手机进不来，原来的还能回来。`remove(remote)` 请一部手机离开。

## 延迟

- 手机的数据每次一有就发，丢一两个也不会漏掉挥拍和按钮。
- 挥拍的 `ago` 已经算上路上的时间，两台设备的钟不一样也没关系。用它去查球在那一刻的位置，玩家就不会觉得“明明打中了”。
- 画面里跟着手机动的东西用 `point` 或 `tilt`，它们不等挥完。
- 电视常常有自己的画面延迟，请玩家打开电视的游戏模式。

## 限制

- 手机的网页要用 https 打开，否则没有传感器，`localhost` 例外。
- 两边要在同一个 Wi-Fi，连不上时见[局域网联机](lan.md#连不上时)。
- iPhone 的网页不能震，声音可以用 `say` 让手机自己放。

自动检查只在 Chrome 里跑，传感器是模拟的。真机只试过一部 iPhone（Safari）配 Mac 上的 Chrome，走真 Wi-Fi。安卓手机还没有试过。
