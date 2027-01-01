// Lets an AI make levels, weapons, things and stories for a game that is played alone. The player
// brings the AI: an address, a key and a model of their own choice. On its own, so that a game
// without it does not carry it. See README.md.
export type { Answer, Ask, AskOptions, KeptLink, Found, Model, Place, Trouble, Turn } from './link';
export { LinkError, PLACES, keepLink, keptLink, connect, findModels } from './link';
export type { Field, Of } from './fields';
export { color, group, list, num, pick, rows, text } from './fields';
export type { Kind, MakeOptions, Progress } from './make';
export { MakeError, look, make } from './make';
export type { Work } from './shelf';
export { Shelf } from './shelf';
