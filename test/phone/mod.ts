// The game inside of the frame for `page.ts`: runs the one thing that each mod brings and says what came out, or
// plays a round with the others in the room of the page.
import { Match } from '../../src/lan';
import { enter, sharedRoom } from '../../src/mods';
import { KIND } from './kind';

const door = enter<{ together: boolean } | undefined>()!, mods = door.load(KIND);
if (door.data?.together) {
  const speed = mods[0]?.speed ?? 1;
  let x = 0;
  const match = new Match(await sharedRoom(door), { read: () => 1, step: (by) => { x += (by[1] ?? 0) * speed; }, save: () => ({ x }) }, 1);
  setInterval(() => { match.step(); door.say(match.state(1)?.x ?? 0); }, 16);
} else door.say(mods.map((m) => door.run(m, 'step', () => m.step?.())));
