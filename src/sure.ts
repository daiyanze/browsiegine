/** Seconds in which the second press counts, and milliseconds in which it is still the same one, of a finger that slipped. */
const WAIT = 3;
const SLIP = 250;
const asked = new WeakMap<Element, { last: number; end: () => void }>();
/** Clicks that were meant. */
const meant = new WeakSet<Event>();

/**
 * For a button with `data-sure="Press again"`, which does something that cannot be undone: the first click only writes that on it, and the second one
 * does it. After three seconds all is as before. Listens before anybody else on the page.
 */
export function makeSure(e: Event): void {
  const b = (e.composedPath()[0] as Element | undefined)?.closest?.<HTMLElement>('[data-sure]');
  if (!b || meant.has(e)) return;
  const was = asked.get(b), now = performance.now();
  if (was && now - was.last > SLIP) { meant.add(e); was.end(); return; }
  e.preventDefault();
  e.stopImmediatePropagation();
  if (was) { was.last = now; return; }
  const words = [...b.childNodes], own = document.createTextNode(b.dataset.sure!);
  const timer = setTimeout(() => asked.get(b)?.end(), WAIT * 1000);
  b.replaceChildren(own);
  b.toggleAttribute('data-asking', true);
  // Where the game has written something else in the meantime, that stays.
  asked.set(b, { last: now, end: () => { clearTimeout(timer); asked.delete(b); b.removeAttribute('data-asking'); if (own.parentNode === b) b.replaceChildren(...words); } });
}
/** The panel was closed: none of its buttons waits any more. */
export const unsure = (root: HTMLElement): void => { for (const b of root.querySelectorAll('[data-asking]')) asked.get(b)?.end(); };
