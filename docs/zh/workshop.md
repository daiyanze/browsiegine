# AI 工坊

让玩家用自己的 AI 给游戏做关卡、武器、物品或故事。玩家填接口地址和密钥，取到模型列表后自己选一个模型。AI 只写数据，不写代码。

::demo workshop 这里的 AI 是假的，不联网，第一次故意画错。看引擎怎样把问题发回去，让它改对

它从 `browsiegine/workshop` 单独引入，不用它的游戏不会带上它。只给单机用：别人没有这些内容，一局里用了它，就不要让这一局联机。用了[局域网联机](https://github.com/daiyanze/browsiegine#readme)的游戏，把原因写进 `Room.open` 和 `Room.join` 的 `solo`，房间就不会开；开局以后才用上的，先调用 `room.leave()`。

## 说清楚要什么

`Kind` 说明一种内容：给 AI 看的介绍、有哪些字段、一个好例子，还有游戏自己的检查。

```ts
import { group, num, text, type Kind, type Of } from 'browsiegine/workshop';

const fields = group({
  name: text('名字', 12),
  damage: num('伤害', 5, 40),
  wait: num('两次之间几秒', 0.2, 2),
});
type Weapon = Of<typeof fields>;

const WEAPON: Kind<Weapon> = {
  about: '这是什么游戏，什么样的武器才好玩……',
  fields,
  sample: { name: '回旋拖鞋', damage: 12, wait: 0.8 },
  check: (w) => (w.damage / w.wait > 60 ? ['damage / wait is over 60, that is too strong'] : []),
};
```

| 字段 | 是什么 |
|---|---|
| `text` | 一段字，最多多少个 |
| `num` | 一个范围里的数，可以只要整数 |
| `pick` | 从几个里选一个，例如游戏已有的招式 |
| `color` | `#1f62c9` 这样的颜色 |
| `rows` | 用字母画的地图，少一两格会自动补 |
| `list`、`group` | 很多个同样的，或几样合在一起 |

没要的东西一律丢掉。`check` 管字段看不出来的事，例如地图走不走得通，可以用 [`Grid`](grid.md) 来算。每个问题写一句话，是给 AI 看的。

## 连上玩家的 AI

<!-- given: const typed = { url: '', key: '' }; declare function ask_player<T>(from: T[]): Promise<T>; -->
```ts
import { connect, findModels } from 'browsiegine/workshop';

const { url, models } = await findModels(typed);         // 玩家填的 { url, key }
const model = await ask_player(models);                  // 让玩家选，不要替他选
const ask = connect({ url, key: typed.key }, model);
```

- `findModels` 也用来检查地址和密钥对不对。它会补全地址，之后用它给回来的 `url`。
- Claude 用它自己的格式，其余地址都按 OpenAI 兼容格式，包括自己电脑上的 Ollama。`PLACES` 是几个常用地址。
- `writes: false` 是按名字猜这个模型写不了文字。
- `choose` 和 `choice` 记住上次的地址和模型。密钥只有玩家同意才记。
- `Ask` 只是一个函数：问题进，文字出。游戏也可以给自己的，上面的例子就是这样。

## 做一件，留下来

<!-- given: import { group, text, type Ask } from 'browsiegine/workshop'; declare const ask: Ask; const WEAPON = { about: '', fields: group({ name: text('', 9) }), sample: { name: '' } }; -->
```ts
import { Shelf, make } from 'browsiegine/workshop';

const shelf = new Shelf('my-game.weapons', WEAPON);      // 做过的，存在浏览器里
const wish = '会飞回来的拖鞋';
const { made } = await make(ask, WEAPON, {
  wish,
  language: '简体中文',
  onProgress: (p) => console.log(p.at, p.go),            // 正在写，或哪里不对
});
shelf.add(wish, made);
```

检查不过，就把问题发回去重写，最多三次，每次都要玩家付费。`from` 在原来那件上改，`signal` 能中途停下。从文件读进来的先用 `look` 检查。

## 出错的时候

<!-- given: declare const work: Promise<unknown>; declare function say(text: string): void; -->
```ts
import { LinkError, MakeError } from 'browsiegine/workshop';

try { await work; } catch (e) {
  if (e instanceof MakeError) say('试了三次都没做好，换个说法试试。');
  else if (e instanceof LinkError && e.trouble === 'key') say('密钥不对。');
  else if (e instanceof LinkError && e.trouble === 'unreachable') say('连不上，或者这个接口不让网页直接调用。');
  else throw e;
}
```

其余几种见 [`Trouble`](api.md#Trouble)。有的接口不让网页直接调用，浏览器分不清这和断网，两种都是 `unreachable`。Ollama 要先用 `OLLAMA_ORIGINS` 允许游戏的网址，Chrome 还会问一次能不能访问本机。

## 看好密钥

- 密钥从网页直接发给玩家填的地址，不经过别处，也不会出现在错误文字和存下的内容里。
- 除了自己电脑和家里网络上的地址，只接受 `https`，也不跟着跳转走。
- 记在浏览器里的密钥，同一个网站上的任何脚本都读得到。放游戏的网站上不要有来路不明的脚本。
- 建议玩家单独建一把密钥，并设花费上限。
- AI 写的字只能当文字显示，不要当网页代码插进去。

完整的样例“让 AI 做一关”在 [examples/level](https://github.com/daiyanze/browsiegine/tree/main/examples/level)。
