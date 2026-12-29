// What an AI made for this player. It stays in this browser. A game that is played together must not
// take anything from here: the others do not have it.
import { keep, kept } from '../kept';
import type { Kind } from './make';
import { look } from './make';

export interface Work<T> { id: number; wish: string; made: T }

export class Shelf<T> {
  /** The newest first. */
  readonly works: Work<T>[] = [];
  private next = 1;

  /** `name` is the key under which the browser keeps them. What is broken or no longer fits the game is left out. */
  constructor(private name: string, private kind: Kind<T>, private most = 40) {
    const { works } = kept(name);
    for (const w of Array.isArray(works) ? works as Partial<Work<unknown>>[] : []) {
      const r = look(kind, w?.made);
      if (!r.wrong.length) this.works.push({ id: this.next++, wish: typeof w.wish === 'string' ? w.wish : '', made: r.made });
    }
  }
  add(wish: string, made: T): Work<T> {
    const w = { id: this.next++, wish, made };
    this.works.unshift(w);
    this.works.length = Math.min(this.works.length, this.most);
    this.save();
    return w;
  }
  drop(id: number): void {
    const i = this.works.findIndex((w) => w.id === id);
    if (i >= 0) this.works.splice(i, 1);
    this.save();
  }
  private save(): void { keep(this.name, { works: this.works }); }
}
