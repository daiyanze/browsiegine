# Getting started

You need Node.js and a tool that bundles TypeScript. This page uses esbuild, which the engine's own tests use as well.

## Install

```bash
mkdir my-game && cd my-game
npm init -y
npm install git+https://github.com/daiyanze/browsiegine.git
npm install -D esbuild
```

The engine is not on npm, so it comes straight from GitHub. Then name the commit you use in `package.json`, and later changes to the engine will not touch your game:

```json
"dependencies": {
  "browsiegine": "git+https://github.com/daiyanze/browsiegine.git#commit"
}
```

You find the commit in the [history](https://github.com/daiyanze/browsiegine/commits/main). To move to another one, change what follows the `#` and run `npm install` again.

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

You get the TypeScript source, so your editor can jump right into the engine. Your `tsconfig.json` needs at least this:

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
