import { whenTyping } from './typing';

/** Runs with each press of a key, for commands. Held keys and shortcuts of the browser do not count. */
export function onPress(fn: (e: KeyboardEvent) => void): void {
  addEventListener('keydown', (e) => { if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) fn(e); });
}

/**
 * Keys as the actions they stand for, read once a step. For games on a page of their own;
 * a game on somebody else's page needs `Input`, which keeps the keys from that page.
 */
export class Keys<A extends string> {
  private held = new Set<string>();
  /** Pressed since the last `flush`, even if it is up again by now. */
  private tapped = new Set<A>();
  private order = new Map<A, number>();
  private count = 0;

  /** `map` goes from key codes to actions. Keys only count while `on` says so. `used` runs with each press that counts. */
  constructor(private map: Record<string, A>, on: () => boolean, used?: () => void) {
    addEventListener('keydown', (e) => {
      const a = this.map[e.code];
      if (e.ctrlKey || e.metaKey || e.altKey || !a || !on()) return;
      e.preventDefault();
      if (e.repeat) return;
      used?.();
      this.held.add(e.code);
      this.tapped.add(a);
      this.order.set(a, ++this.count);
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    whenTyping(() => this.clear());
  }

  down(a: A): boolean {
    if (this.tapped.has(a)) return true;
    for (const c of this.held) if (this.map[c] === a) return true;
    return false;
  }
  /** Only true in the step after it was pressed, for what a held key must not repeat. */
  hit(a: A): boolean { return this.tapped.has(a); }
  /** -1, 0 or 1. Of two opposite keys the one pressed last counts. */
  axis(less: A, more: A): number {
    const [l, m] = [this.down(less), this.down(more)];
    return l && m ? (this.order.get(more)! > this.order.get(less)! ? 1 : -1) : +m - +l;
  }
  /** Call after every step has read what it needs. */
  flush(): void { this.tapped.clear(); }
  clear(): void { this.held.clear(); this.tapped.clear(); }
}
