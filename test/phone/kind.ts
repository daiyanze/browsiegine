import { ModKind, num, run } from '../../src/mods';

/** What the mods of the check can bring: something to run, or how fast the players of the round go. */
export const KIND = new ModKind({ call: 'Check', api: 1, parts: { step: run<() => unknown>(), speed: num(1, 50) } });
