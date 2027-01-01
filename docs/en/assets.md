# Loading files

Pictures and recordings are loaded together, and the game begins when all are there. Nobody plays without seeing the hero, and the first shot is heard.

::demo assets Press Load, then the picture to jump. To see it fail, go offline before you press Load, and try again once you are back

## Assets

```ts
import { Assets, Clips, Figures } from 'syndroo';

const files = new Assets({
  pictures: { cat: ['cat-stand.png', 'cat-run.png'], sky: 'sky.png' },
  sounds: { jump: 'jump.wav', step: ['step-1.wav', 'step-2.wav'] },
}, (progress) => console.log(`${Math.round(progress * 100)}%`));

await files.load();

const sky = files.picture('sky');            // one picture, ready for drawImage
const art = new Figures<'cat'>(16, 16, 8, 15);
await art.load({ cat: files.picture('cat') });   // a name with a list gives a list
const sound = new Clips({ jump: files.sound('jump'), step: files.sound('step') });
```

- Take the pictures and make the `Clips` once `load` is done. [Stereo](sound.md#stereo) takes what `sound` gives as well, and the `Atlas` for 3D takes the pictures.
- Loading sounds needs no press, but **playing them does**, so still call `wake` in one.
- The progress is counted in files, from 0 to 1, and never goes back. Instead of the callback you can read `files.progress` in every frame.
- An address that is written several times is loaded once. At most 6 files are loaded at a time.
- Keep the files on the same site as the game, or put them into it as `data:` addresses.

## When it fails

A file that fails is asked for twice more by itself. If that does not help, `load` throws an `AssetsError` that says what is missing. Call `load` again and it loads only that; what is there stays. In Safari, pictures from another server that never answer keep their connections, so put pictures on your own site if you can.

<!-- given: declare const files: import('syndroo').Assets, retry: HTMLButtonElement, begin: () => void; -->
```ts
import { AssetsError } from 'syndroo';

async function load(): Promise<void> {
  retry.hidden = true;
  try { await files.load(); } catch (e) {
    if (!(e instanceof AssetsError)) throw e;
    // Without some sounds one can still play, and those are silent
    if (e.pictures.length) { retry.hidden = false; return; }
  }
  begin();
}
retry.onclick = load;
void load();
```

- `picture` throws while a picture is not there, and says which. `sound` gives the recordings that are there, or an empty list.
- A file that takes longer than 60 seconds has failed. The third argument changes that, for large files or to give up sooner.
