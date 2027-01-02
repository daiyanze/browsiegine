import { pagerOf } from './pager';

/** What takes letters or arrows for itself. Of the others only a slider does, and that only to the side. */
const PLAIN = ['checkbox', 'radio', 'range', 'button', 'submit', 'reset', 'color', 'file', 'image'];
export const slider = (el: Element): el is HTMLInputElement => el instanceof HTMLInputElement && el.type === 'range';
/** Whether keys are for what is written or chosen there, and not for the panel. */
export const writes = (el: Element | null | undefined): boolean => !!el?.matches?.('textarea, select, [contenteditable=""], [contenteditable="true"]') || (el instanceof HTMLInputElement && !PLAIN.includes(el.type));

/** One step of a slider or a list to choose from, as if by hand. False where it is neither. */
export function turn(el: Element, by: number): boolean {
  let was: string;
  if (slider(el)) { was = el.value; if (by > 0) el.stepUp(); else el.stepDown(); }
  else if (el instanceof HTMLSelectElement) {
    was = el.value;
    let i = el.selectedIndex + by;
    while (el.options[i]?.disabled) i += by;
    if (el.options[i]) el.selectedIndex = i;
  } else return false;
  if (el.value !== was) for (const type of ['input', 'change']) el.dispatchEvent(new Event(type, { bubbles: true }));
  return true;
}

const ABLE = 'button, a[href], summary, input, select, textarea, [tabindex="0"]';
/** What is one of several, of which one is chosen. */
export const ONE_OF = '[aria-pressed], [aria-checked], [aria-selected], input[type="radio"]';
const chosen = (el: HTMLElement): boolean => (el instanceof HTMLInputElement ? el.checked : ['aria-pressed', 'aria-checked', 'aria-selected'].some((a) => el.getAttribute(a) === 'true'));
export const usable = (el: Element): boolean => el.matches(ABLE);
/** The row with `data-row` that this belongs to: several things that are one place for the focus. */
export const rowOf = (el: Element): HTMLElement | null => el.closest<HTMLElement>('[data-row]');

/** Everything in a panel that can be used now. Of a row only the one place where the focus can be, unless all are asked for. */
export function able(root: HTMLElement, all = false): HTMLElement[] {
  const there = Array.from(root.querySelectorAll<HTMLElement>(ABLE)).filter((el) => !el.matches(':disabled') && !el.closest('[inert]') && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden');
  if (all) return there;
  const stops = new Map<HTMLElement, HTMLElement>();
  for (const el of there) { const row = rowOf(el); if (row && (!stops.has(row) || (stops.get(row) !== row && el.matches(ONE_OF) && chosen(el)))) stops.set(row, el); }
  return there.filter((el) => { const row = rowOf(el); return !row || stops.get(row) === el; });
}

let busy = false;
/** Whether a click is one step along several, after which another may follow, and so not yet the choice itself. */
export const stepping = (): boolean => busy;
/** Those of `all` in this box of which one is chosen. */
export const several = (box: HTMLElement, all: HTMLElement[]): HTMLElement[] => all.filter((o) => o !== box && box.contains(o) && o.matches(ONE_OF));

/** The next one of several in a box, or the one before, as if it was pressed. Without any, it presses the button in there that goes a step, with `data-by`. False when there is nothing to step. */
export function step(box: HTMLElement, by: number, round: boolean): boolean {
  const there = able(box, true), all = several(box, there), at = all.findIndex(chosen), next = at < 0 ? (by > 0 ? 0 : all.length - 1) : at + by;
  const to = all.length ? all[round ? (next + all.length) % all.length : next] : there.find((e) => Math.sign(Number(e.dataset.by)) === by);
  if (to && to !== all[at]) {
    const focus = (box.getRootNode() as Document | ShadowRoot).activeElement;
    busy = true;
    try { to.click(); } finally { busy = false; }
    // The one that had the focus is no place for it any more.
    if (all.length && focus && focus !== box && box.contains(focus)) to.focus({ preventScroll: true });
    if (to.getClientRects().length && !pagerOf(to)) to.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  return !!all.length || !!to;
}
