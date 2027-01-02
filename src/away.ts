/** Whether the page is out of sight: another tab or app is in front, or the phone is locked. */
export const away = (): boolean => typeof document !== 'undefined' && !!document.hidden;
/** Calls this whenever the page goes out of sight or comes back. Returns what stops that. */
export function onAway(fn: () => void): () => void {
  if (typeof document === 'undefined' || !document.addEventListener) return () => {};
  document.addEventListener('visibilitychange', fn);
  return () => document.removeEventListener('visibilitychange', fn);
}
