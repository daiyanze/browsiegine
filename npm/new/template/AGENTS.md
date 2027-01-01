# __TITLE__

A browser game in TypeScript, made with the Syndroo engine (npm package `syndroo`).

Before you write code that uses the engine, read `node_modules/syndroo/skills/syndroo/SKILL.md`. It has the docs of the installed version; do not write its API from memory.

- `src/rules.ts` has the rules: fixed steps, plain data, no clock, no `Math.random`, nothing of the page.
- `src/main.ts` has input, sound and picture, and only reads the state.
- After a change run `__PM__ run check`, then play it with `__PM__ run dev`.
