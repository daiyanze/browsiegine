# 传感器、麦克风和摄像头

倾斜手机、对着麦克风喊、在摄像头前挥手，都可以拿来玩。`Motion` 读手机怎么拿着、怎么动，`Mic` 听声音多大、多高，`Webcam` 给出画面和哪里在动。

三个的用法一样：在点击里调用 `open`，浏览器会问玩家；不用时调用 `shut`。声音和画面只在这台设备上用，引擎不保存，也不发出去。

<!-- given: declare const button: HTMLButtonElement; declare function useKeys(): void; -->
```ts
import { Motion, SenseError } from 'syndroo';

const motion = new Motion();
button.onclick = async () => {
  try { await motion.open(); }
  catch (e) { if (e instanceof SenseError) useKeys(); }   // 没有就换别的办法玩
};
```

`SenseError` 的 `why` 说明为什么打不开。总会有人没有或不允许，所以请留一种不用它们也能玩的办法。

| `why` | 意思 |
|---|---|
| `denied` | 玩家、浏览器、系统或外层的网页不允许 |
| `none` | 这台设备没有。大多数电脑没有动作传感器 |
| `busy` | 有，但现在用不了，可能被别的程序占着 |
| `unsupported` | 浏览器不支持，或者网页不是用 https 打开的 |

## Motion

陀螺仪、加速度计和指南针。手机横着竖着、哪边朝上，引擎都会换算好：x 总是屏幕的右边，y 总是屏幕的下边。

::demo tilt 手机上按一下按钮，倾斜来滚球，摇一摇换颜色；电脑上用方向键

<!-- given: import { Motion } from 'syndroo'; declare const motion: Motion, me: { x: number; y: number }, view: { yaw: number; pitch: number }; declare function reload(): void; -->
```ts
motion.level();                            // 开局时：现在这样拿着就算放平

function step(): void {
  me.x += motion.tilt.x * 5;               // 和手柄摇杆一样，长度 0 到 1，向下为正
  me.y += motion.tilt.y * 5;
}
function frame(): void {
  const [right, down] = motion.turned();   // 上次读过以后转了多少度，用来瞄准
  view.yaw += right;
  view.pitch += down;
  if (motion.shaken()) reload();           // 上次读过以后有没有摇过
}
```

| 名字 | 给什么 |
|---|---|
| `tilt` | 比放平时歪了多少，`{ x, y }` |
| `level()` | 把现在的拿法当成放平。`open` 时会自动做一次 |
| `full` | 歪多少度算到底，默认 25。写在 `new Motion(35)` 里，也能随时改 |
| `turned()` | 转了多少度，`[右, 下]`。平放着和竖着拿都对 |
| `shaken()` | 有没有摇过 |
| `point` | 手机上端指着哪里，和 `level` 时差多少度，`{ x, y }`，右和下为正 |
| `swung()` | 上次读过以后挥的一下，没有就是 `null`，见下面 |
| `push` | 现在被推得多猛，单位 m/s²，不含重力，`{ x, y, z }`，z 朝向玩家 |
| `heading` | 面朝哪里，从正北顺时针 0 到 360 度，没有指南针就是 `null` |

- 每局开始时调用 `level`，这样坐着、躺着都能玩。
- 倾斜的游戏最好锁定屏幕方向，不然歪得太多时画面会自己转过来。iPhone 的网页锁不了，请提醒玩家打开系统的方向锁定。
- 指南针在室内常常不准，别让玩法只靠它。
- 没有陀螺仪的便宜手机也有 `tilt`，只是慢一点，但 `turned` 一直是 0。

### 挥动

把手机当球拍、剑或魔杖时用 `swung`。它看的是手机上端扫过去有多快，加上手移动得有多快，所以正握、侧握都行，整只手往上抬也算。

<!-- given: import { Motion } from 'syndroo'; declare const motion: Motion, ball: { at(ago: number): number }; declare function hit(power: number): void; -->
```ts
function frame(): void {
  const s = motion.swung();                // { x, y, speed, ago }
  if (s && s.x > 0.7 && ball.at(s.ago) < 1) hit(s.speed / 1000);
}
```

- `x`、`y` 是往哪边挥，长度 1，右和下为正。左右是从 `level` 时上端对着的方向看的，所以请玩家先对准屏幕再按一下按钮，在那里调用 `level`。
- `speed` 是最快时每秒多少度（手的移动也折算在内），手腕一抖大约 400，用力挥 1000 以上。低于 `brisk`（默认 250）的不算；手腕上下动得慢，所以往上下挥时约三分之二就够。
- 挥得开始变慢时才知道这一下有多快，所以总会晚一点。`ago` 说最快的那一刻是多少毫秒以前，判断打没打中时用那一刻的球。
- 往后引拍也可能算一下，方向相反。打空了别扣分，就不会有问题。挥完马上慢慢收回来的不算。
- `point` 会慢慢偏，隔一会儿就让玩家重新 `level`。手机竖直朝天时，左右的度数没有意义。
- 没有陀螺仪的手机没有 `point` 和 `swung`。

手机挥、画面在电脑上，见[手机当手柄](remote.md)。

## Mic

喊得越大声跳得越高、吹灭蜡烛、唱歌控制高低，都用它。想让玩家互相说话，用 [`Voice`](lan.md#语音)。

::demo mic 出声让气球升起来，哼歌会画出音高；没有麦克风就按住画面

<!-- given: declare const button: HTMLButtonElement, me: { vy: number; y: number }; -->
```ts
import { Mic } from 'syndroo';

const mic = new Mic(() => { /* 麦克风被拔掉了 */ });
button.onclick = () => mic.open().catch(() => {});

function frame(): void {
  if (mic.level > 0.6) me.vy = 9;          // 0 是安静的房间，说话大约 0.5，喊叫接近 1
  const hz = mic.pitch();                  // 唱的是哪个音，没有就是 null
  if (hz) me.y = Math.log2(hz / 110);      // 高一个八度就加 1
}
```

- 每个人的麦克风和房间都不一样，数字只能当大概。最好让玩家先试着喊一声，再定门槛。
- `pitch` 找 70 到 1000 Hz 的音，人唱歌和哼歌都在里面。每帧只问一次。
- 游戏自己的声音会尽量消掉，但手机外放得很响时还是可能听到。
- `mics()` 列出所有麦克风，`open(id)` 换成其中一个。`stream` 是原始的声音流，想录音可以交给 `MediaRecorder`。
- iPhone 打开麦克风后，系统可能会把游戏的其他声音调小。

## Webcam

把玩家画进游戏，再看画面的哪一块在动。名字不叫 `Camera`，因为那是[游戏世界的镜头](draw.md)。

::demo webcam 打开摄像头，挥手戳破泡泡；没有摄像头就用鼠标或手指

<!-- given: declare const button: HTMLButtonElement, g: CanvasRenderingContext2D; declare function pop(): void; -->
```ts
import { Webcam } from 'syndroo';

const cam = new Webcam(() => { /* 摄像头被拔掉了 */ });
button.onclick = () => cam.open().catch(() => {});

function frame(): void {
  cam.look(innerWidth / innerHeight);              // 每帧一次，写上画出来的宽高比
  cam.draw(g, 0, 0, innerWidth, innerHeight);      // 铺满，多出来的切掉
  if (cam.stir(0.4, 0.1, 0.2, 0.2) > 0.3) pop();   // 这一块有三成以上在动
  const hand = cam.where();                        // 动的地方的中心，没有就是 null
}
```

- 位置都从 0 到 1，左上角是 0，和玩家看到的画面一致，照镜子的左右也算好了。
- `open({ back: true })` 用手机背后的摄像头，这时不照镜子。`mirrored` 可以自己改。
- `cams()` 列出所有摄像头，`open({ id })` 换成其中一个。
- 它只知道哪里在动，不知道那是手还是脸。要认手、认脸，把 `video` 交给别的库，例如 MediaPipe；引擎不带这些，因为它们有好几 MB。
- 3D 里当贴图用：`new VideoTexture(cam.video)`，这个来自 three.js。

## 切走的时候

玩家切到别的标签页或应用，或者锁了屏，`Mic` 和 `Webcam` 就把麦克风和摄像头关上，系统的提示灯也会灭；回来时自动再打开，不用写什么。体感由浏览器自己停，`level` 定的方向不变。

- 关着的时候 `live` 是假，`level` 是 0。回来后要过一小会儿才重新是真，别一看到假就让玩家再按一次。
- 回来后再也打不开，例如被别的程序占着，就调用你给构造函数的那个函数，和被拔掉一样。
- 每次回来，`mic.stream` 都是新的。正在录音，或者把它交给了别的库，请写 `mic.stays = true`，切走也不关。`Webcam` 也有 `stays`。
- 只允许了一次的玩家，离开久了，回来时浏览器可能再问一次。
- 和朋友说话的 [`Voice`](lan.md#语音) 不会关，切走了也能接着聊。

## 浏览器的限制

- 网页要用 https 打开，`localhost` 例外。
- 游戏放在别的网站的内嵌框里时，框上要写 `allow="microphone; camera; accelerometer; gyroscope; magnetometer"`。iOS 26 刚出时有个毛病，允许了内嵌框也收不到动作，后来已经修好，请玩家更新系统，或者单独打开游戏。
- iPhone 每次重新打开网页都可能再问一次。玩家拒绝以后，再按按钮不一定会再问，请告诉玩家可以重新打开网页或 Safari。
- 光线和距离传感器在 Safari 里没有，Chrome 默认也用不了，所以引擎没有做。

自动检查只在 Chrome 里跑，用的是模拟的传感器、麦克风和摄像头。倾斜、摇一摇、挥拍、麦克风和摄像头都在一部真 iPhone 上试过，真的安卓手机还没有试过。
