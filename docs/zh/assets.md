# 加载素材

图片和录音放在一起等，全部到齐再开局：不会开局后角色还没出来，也不会第一枪没声音。

::demo assets 点“开始加载”，再点画面跳一下。想看失败的样子，先断网再点加载，连上网后点重试

## Assets

```ts
import { Assets, Clips, Figures } from 'syndroo';

const files = new Assets({
  pictures: { cat: ['cat-stand.png', 'cat-run.png'], sky: 'sky.png' },
  sounds: { jump: 'jump.wav', step: ['step-1.wav', 'step-2.wav'] },
}, (progress) => console.log(`${Math.round(progress * 100)}%`));

await files.load();

const sky = files.picture('sky');            // 一张图，直接 drawImage
const art = new Figures<'cat'>(16, 16, 8, 15);
await art.load({ cat: files.picture('cat') });   // 名字下写的是列表，拿到的也是列表
const sound = new Clips({ jump: files.sound('jump'), step: files.sound('step') });
```

- 等 `load` 完成后再取图片、再建 `Clips`。[Stereo](sound.md#stereo) 也收 `sound` 给的录音，3D 的 `Atlas` 也收图片。
- 加载声音不用等玩家按下，**出声还是要**，所以照样要在按下时调用 `wake`。
- 进度按文件个数算，从 0 到 1，不会倒退。不想用回调，就每帧读 `files.progress`。
- 同一个地址写了几次也只下载一次，最多同时下载 6 个。
- 文件要和游戏放在同一个网站，或者用 `data:` 地址写进游戏里。

## 失败和重试

每个文件失败后会自动再试两次。还是不行，`load` 就抛出 `AssetsError`，里面写着缺哪些。再调用一次 `load` 只下载缺的，已经到的不会重来。在 Safari 里，别的服务器上一直没回应的图片会占着连接，所以图片最好放在自己的网站上。

<!-- given: declare const files: import('syndroo').Assets, retry: HTMLButtonElement, begin: () => void; -->
```ts
import { AssetsError } from 'syndroo';

async function load(): Promise<void> {
  retry.hidden = true;
  try { await files.load(); } catch (e) {
    if (!(e instanceof AssetsError)) throw e;
    // 只缺声音时照样能玩，缺的那几个不响
    if (e.pictures.length) { retry.hidden = false; return; }
  }
  begin();
}
retry.onclick = load;
void load();
```

- 图片没到就去取，`picture` 会报错并写明是哪一个。声音没到，`sound` 只给已经到的，一个都没有就是空列表。
- 一个文件超过 60 秒没下完算失败。文件很大或者想早点放弃，用第三个参数改。
