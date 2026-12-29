// What a page keeps for the next visit. A browser may refuse to keep anything, and what is there may
// be old or broken: then a game starts with its usual values. A key, once in use, must never change.

/** Where a page may not keep anything, it is at least remembered until it is closed. */
const memo: Record<string, string> = {};

/** What was kept under `key`, or an empty object. Check every value before you use it. */
export function kept(key: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(keptText(key) || '{}');
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  } catch { return {}; }
}
export function keep(key: string, value: object): void { keepText(key, JSON.stringify(value)); }

/** The same for a plain text. '' when there is none. */
export function keptText(key: string): string {
  try { return localStorage.getItem(key) ?? memo[key] ?? ''; } catch { return memo[key] ?? ''; }
}
export function keepText(key: string, text: string): void {
  memo[key] = text;
  try { localStorage.setItem(key, text); } catch { /* Remembered, then. */ }
}
