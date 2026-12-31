// The game inside of the frame for `page.ts`: runs the one thing that each mod brings and says what came out.
import { ModKind, enter, run } from '../../src/mods';

const door = enter()!;
const mods = door.load(new ModKind({ call: 'Check', api: 1, parts: { step: run<() => unknown>() } }));
door.say(mods.map((m) => door.run(m, 'step', () => m.step?.())));
