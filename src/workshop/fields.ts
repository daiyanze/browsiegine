// What a work is made of. A field tells the AI what to write there, and reads what it wrote: only
// what a field asks for gets through, so whatever comes out of an AI, a game gets data of the shape
// it knows. The complaints are read by the AI, not by players.

export interface Field<T> {
  /** For the AI. `pad` is how far the lines after the first one are moved in. */
  tell(pad: string): string;
  /** The value as the game may use it. Whatever is wrong goes into `wrong`, and then the value is of no use. */
  read(value: unknown, at: string, wrong: string[]): T;
}
export type Of<F> = F extends Field<infer T> ? T : never;

const show = (v: unknown): string => { const s = JSON.stringify(v) ?? 'nothing'; return s.length > 60 ? s.slice(0, 57) + '...' : s; };

/** A text of at most `most` letters. It is shown as text, never as markup. */
export function text(about: string, most: number): Field<string> {
  return {
    tell: () => `text, at most ${most} letters: ${about}`,
    read(v, at, wrong) {
      const s = typeof v === 'string' ? v.trim() : '';
      if (!s) wrong.push(`${at}: a text is missing`);
      else if ([...s].length > most) wrong.push(`${at}: ${[...s].length} letters, at most ${most} are allowed`);
      return s;
    },
  };
}

export function num(about: string, least: number, most: number, whole = false): Field<number> {
  return {
    tell: () => `${whole ? 'whole ' : ''}number from ${least} to ${most}: ${about}`,
    read(v, at, wrong) {
      const n = typeof v === 'string' && v.trim() ? Number(v) : v;
      if (typeof n !== 'number' || !Number.isFinite(n) || n < least || n > most || (whole && !Number.isInteger(n))) {
        wrong.push(`${at}: ${show(v)} is no ${whole ? 'whole ' : ''}number from ${least} to ${most}`);
        return least;
      }
      return n;
    },
  };
}

export function pick<const T extends string>(about: string, from: readonly T[]): Field<T> {
  return {
    tell: () => `one of ${from.map((f) => `"${f}"`).join(', ')}: ${about}`,
    read(v, at, wrong) {
      if (from.includes(v as T)) return v as T;
      wrong.push(`${at}: ${show(v)} is none of ${from.join(', ')}`);
      return from[0];
    },
  };
}

/** Six digits, such as #1f62c9. */
export function color(about: string): Field<string> {
  return {
    tell: () => `colour such as "#1f62c9": ${about}`,
    read(v, at, wrong) {
      if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase();
      wrong.push(`${at}: ${show(v)} is no colour of six digits`);
      return '#000000';
    },
  };
}

export function list<T>(about: string, of: Field<T>, least: number, most: number): Field<T[]> {
  return {
    tell: (pad) => `list of ${least} to ${most}: ${about}. Each one is ${of.tell(pad)}`,
    read(v, at, wrong) {
      const a = Array.isArray(v) ? v : [];
      if (a.length < least || a.length > most) wrong.push(`${at}: ${a.length} entries, not ${least} to ${most}`);
      return a.slice(0, most).map((x, i) => of.read(x, `${at}[${i}]`, wrong));
    },
  };
}

/**
 * A map drawn with letters, one text per row. AIs draw well and count badly, so rows that are a
 * little short are filled up with the first letter and the ends of long ones are cut.
 */
export function rows(about: string, letters: Record<string, string>, wide: number, least: number, most: number): Field<string[]> {
  const blank = Object.keys(letters)[0];
  const slip = Math.max(2, Math.round(wide / 5));
  return {
    tell: (pad) => `list of ${least} to ${most} texts of exactly ${wide} letters, the rows of a map from top to bottom: ${about}. The letters:${Object.entries(letters).map(([l, a]) => `\n${pad}  ${l} ${a}`).join('')}`,
    read(v, at, wrong) {
      const a = Array.isArray(v) ? v : typeof v === 'string' ? v.trim().split('\n') : [];
      if (a.length < least || a.length > most) wrong.push(`${at}: ${a.length} rows, not ${least} to ${most}`);
      return a.slice(0, most).map((r, y) => {
        const row = typeof r === 'string' ? [...r] : [];
        if (Math.abs(row.length - wide) > slip) wrong.push(`${at}[${y}]: ${row.length} letters, not ${wide}`);
        const odd = [...new Set(row)].filter((l) => !Object.hasOwn(letters, l));
        if (odd.length) wrong.push(`${at}[${y}]: unknown letters ${show(odd.join(''))}`);
        return row.slice(0, wide).join('').padEnd(wide, blank);
      });
    },
  };
}

export function group<F extends Record<string, Field<unknown>>>(fields: F): Field<{ [K in keyof F]: Of<F[K]> }> {
  return {
    tell: (pad) => `{\n${Object.entries(fields).map(([k, f]) => `${pad}  "${k}": ${f.tell(pad + '  ')}`).join('\n')}\n${pad}}`,
    read(v, at, wrong) {
      const o = v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
      if (o !== v) wrong.push(`${at || 'the answer'}: not an object`);
      return Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f.read(Object.hasOwn(o, k) ? o[k] : undefined, at ? `${at}.${k}` : k, wrong)])) as { [K in keyof F]: Of<F[K]> };
    },
  };
}
