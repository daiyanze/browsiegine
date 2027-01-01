/** Those that were asked to begin and have not yet, with how to ask again. */
const asleep = new Map<AudioContext, () => void>();
const again = (): void => {
  for (const [c, begin] of asleep) if (c.state === 'running' || c.state === 'closed') asleep.delete(c); else begin();
};

/**
 * Lets a sound card begin, inside of a press. An iPhone does not count the start of a touch as one, only its
 * end, and a game that asks at the start would stay silent. So it is asked once more when the finger leaves.
 */
export function awake(c: AudioContext, begin = (): void => { c.resume().catch(() => {}); }): void {
  // Even one that says it runs: it may just have been told to stop.
  begin();
  if (c.state === 'running') return;
  for (const e of ['touchend', 'click']) addEventListener(e, again, true);
  asleep.set(c, begin);
}
