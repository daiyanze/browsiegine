/** A mod as the player brought it: nothing in it has been looked at yet. */
export interface ModFile {
  /** Of the file. Problems are told under this name. */
  name: string;
  text: string;
  /** Code that runs, or else plain JSON. */
  script: boolean;
}
/** `why`: too `big`, `empty`, or neither .js nor .json. */
export class ModFileError extends Error {
  constructor(readonly why: 'big' | 'empty' | 'kind') { super(`this file cannot be a mod: ${why}`); this.name = 'ModFileError'; }
}

/** From a text, for mods that are written or pasted on the page. The end of the name says what it is. */
export function modFile(name: string, text: string): ModFile {
  const end = /\.(js|json)$/i.exec(name)?.[1].toLowerCase();
  if (!end) throw new ModFileError('kind');
  text = text.replace(/^\ufeff/, '');
  if (!text.trim()) throw new ModFileError('empty');
  return { name, text, script: end === 'js' };
}
/** From a file that the player chose or dropped. Throws a `ModFileError`. */
export async function readModFile(file: File, most = 2_000_000): Promise<ModFile> {
  if (file.size > most) throw new ModFileError('big');
  return modFile(file.name, await file.text());
}

/** The line where a text stops being JSON. Browsers know, but few of them say it. */
export function badLine(text: string): number {
  let at = 0;
  const skip = (re: RegExp): boolean => { re.lastIndex = at; const m = re.exec(text); if (m) at = re.lastIndex; return !!m; };
  const space = () => skip(/[ \t\r\n]*/y);
  const word = () => skip(/"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y);
  const many = (end: RegExp, one: () => boolean): boolean => {
    space();
    if (skip(end)) return true;
    do { space(); if (!one()) return false; space(); } while (skip(/,/y));
    return skip(end);
  };
  const value = (): boolean => {
    space();
    if (skip(/\{/y)) return many(/\}/y, () => word() && (space(), skip(/:/y)) && value());
    if (skip(/\[/y)) return many(/\]/y, value);
    return word() || skip(/-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/y);
  };
  value();
  space();
  return text.slice(0, at).split('\n').length;
}
