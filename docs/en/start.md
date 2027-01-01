# Getting started

You need [Node.js](https://nodejs.org) 20 or later. One command makes a game that you can play and change at once, and the rest of this page does the same by hand.

## With one command

```bash
npx syndroo@latest new my-game
cd my-game
npm run dev
```

Open the address it prints. Collect the stars, keep away from the rocks, and dash through them with Space. When you change the code, the page opens again by itself. A phone on the same Wi-Fi can open the address after `Network`.

| File | What is in it |
|---|---|
| `src/rules.ts` | The rules and the numbers. Start here: change `SPEED` or `MORE` |
| `src/main.ts` | The input, the sounds and the picture |
| `public/index.html`, `public/style.css` | The title, the pause and the end, and how they look |

`npm run check` checks the types. `npm run build` makes the folder `public` ready for any static host.

The words of the game follow the language of your system, and `--lang en` or `--lang zh` chooses one. A folder that has something in it is left alone. With `pnpm dlx` or `bunx` in place of `npx`, the game is installed with that one. The command is there in every version after 0.5.0.

## By hand

This needs a tool that bundles TypeScript. Here it is esbuild, which the command above and the engine's own tests use as well.

## Install

```bash
mkdir my-game && cd my-game
npm init -y
npm install syndroo
npm install -D esbuild
```

npm writes the version you got into `package.json`. The API still changes between versions such as 0.3 and 0.4, and you move on only when you ask for it, with `npm install syndroo@latest`. Every version says what changed under [Releases](https://github.com/daiyanze/syndroo/releases).

To try something that is not out yet, take a commit from GitHub, by its number in the [history](https://github.com/daiyanze/syndroo/commits/develop). You then get the TypeScript source, which your bundler has to handle:

```json
"dependencies": {
  "syndroo": "git+https://github.com/daiyanze/syndroo.git#commit"
}
```

Up to 0.2 the engine was called `@syndroo/engine` and came only from GitHub. [The notes of 0.3.0](https://github.com/daiyanze/syndroo/releases/tag/v0.3.0) say how to move.

## A page

Make an `index.html`:

```html
<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>My game</title>
<style>
  body { margin: 0; }
  canvas { position: fixed; inset: 0; width: 100%; height: 100%; touch-action: none; }
</style>
<canvas></canvas>
<script type="module" src="main.js"></script>
```

## A first game

Save the source below as `main.ts`. Click the picture first, then collect stars with the arrow keys or WASD, or press on the picture and the square follows.

::demo first open Collect the stars with the arrow keys, WASD or by pressing on the picture

It has four parts, and so has every other example here: input, state, rules, picture. The rules look only at the input and the state, and the picture only reads the state. [Rules and pictures](rules.md) says why.

## Run it

```bash
npx esbuild main.ts --bundle --format=esm --outfile=main.js --servedir=. --watch
```

Open the address it prints. After a change, reload the page. When you want to publish:

```bash
npx esbuild main.ts --bundle --format=esm --minify --outfile=main.js
```

Put `index.html` and `main.js` on any static host.

## Types in your editor

The package brings its types, so your editor knows every part of the engine. Your `tsconfig.json` needs at least this:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true
  }
}
```

## Writing with an AI assistant

These docs come inside the package, so an assistant can look up how your very version works. Run this once in your game, and Claude Code, Cursor and others find them by themselves:

```bash
npx skills sync
```

It only links to the installed package, so after an update the assistant reads the new docs. Without that command you can tell it to read `node_modules/syndroo/skills/syndroo/SKILL.md` first.

An assistant that only sees the web starts at [llms.txt](https://syndroo.com/llms.txt). Every page here is there as Markdown as well: put `.md` where the address has `.html`, or at its end. If you install from GitHub, use this too, because the package from there holds only the source.
