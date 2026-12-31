# Syndroo

A small web game engine in TypeScript. It runs the loop, input, sound, saving, camera, particles, 3D pictures, web pages as maps, and play on a local network. Rules, numbers and looks stay in your game.

Docs with examples that run: https://syndroo.com/en/ · 中文文档：https://syndroo.com/zh/

```bash
npm install @syndroo/engine
```

```ts
import { Loop, Keys } from '@syndroo/engine';              // 2D and everything general
import { Stage, Shapes } from '@syndroo/engine/solid';     // 3D, drawn with WebGL
import { openWebGPU } from '@syndroo/engine/solid/webgpu'; // 3D drawn with WebGPU instead
import { Room, Match, Voice, Chat } from '@syndroo/engine/lan'; // LAN play, voice and text chat
```

Each part comes along only when you import it. The package holds ES modules and their types, for a bundler such as esbuild or Vite.

What changed in each version: https://github.com/daiyanze/syndroo/releases

MIT. The 3D part uses three.js, which is MIT as well, so keep its notice when you ship it.
