# Help and contributing

## There is no sound

Browsers let sound begin only from a press. Check that you call `wake` where you handle a click, a touch or a key. The silent switch of an iPhone mutes it too.

## Keys do nothing

- A game inside a frame has to be clicked first.
- `Keys` ignores the keyboard while its second argument returns false.
- Do you call `flush` at the end of every step? Outside of `steps`, it loses keys that were only tapped.

## The picture is blurred

The canvas needs more pixels than CSS pixels. Scale by what [`fillWindow`](draw.md#filling-the-window) returns. For pixel art, also set `g.imageSmoothingEnabled = false`.

## The game jumps when its tab comes back

`dt` is 0.1 seconds at most, so it is only a few steps. To stop completely, pause on `visibilitychange` and call `loop.rest()` when you go on.

## Which browsers does it run in

The examples are built for Chrome 111 and Safari 16.4, and the automatic tests run in Chrome, in Safari on a Mac, and in simulated iPhones and Android phones. Real phones and Firefox are not part of them. If something is wrong in another browser or on a real phone, please [tell us](https://github.com/daiyanze/syndroo/issues).

## May I use it commercially

Yes. The engine has the MIT licence, so keep the notice in `LICENSE`. The 3D part uses three.js, which is MIT as well, so if you use that part keep its notice too.

## Changing the engine

```bash
git clone https://github.com/daiyanze/syndroo.git
cd syndroo
bun install
bun run test
bun run docs     # makes these docs, in docs/out
```

To try a change in your game, run `npm link ../syndroo` in the folder of the game, and `npm install` to go back afterwards.

Before you send a change:

- `src/` imports nothing from outside and mentions no particular game. Only `src/solid/` may import three.js.
- Something goes in when at least two games really need it. Each file does one thing. `src/lan/` is the exception: it is there for everybody who wants to play together.
- If something behaves differently than before, say so in your description.
- The docs are in `docs/zh` and `docs/en`, their examples in `docs/demos`. `bun run test` checks that the code in the docs passes the type check and that the examples run.
