// Lets players change a game with files of their own. The game says what a mod may contain; reading, checking,
// shutting in and saying what is wrong is done here. On its own, so that a game without mods does not carry it.
export type { Fault, Of, Shape, Texts } from './shape';
export { color, flag, group, list, map, num, pick, run, text, textIn, texts, within } from './shape';
export type { ModAbout, ModOf, ModRules } from './kind';
export { ModKind } from './kind';
export type { ModFile } from './file';
export { ModFileError, modFile, readModFile } from './file';
export type { FrameOptions, Problem } from './frame';
export { ModFrame } from './frame';
export { Door, enter } from './door';
export type { ModAnswer, ModDiffers, ModRoom, SharedModsOptions } from './together';
export { SharedMods, SharedModsError } from './together';
export { FrameRoom, shareRoom, sharedRoom } from './relay';
