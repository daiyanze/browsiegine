// For the program that a game runs on, without a player and without a page. The players still use `syndroo/lan`.
export type { ServerAbout, ServerLine } from './server';
export { ServerRoom, steady } from './server';
export type { TeamRoom, TeamsAbout } from './teams';
export { Teams } from './teams';
export type { Around, Blind, Cast } from './around';
export { aroundCast } from './around';
export type { BeaconAbout, ShownRoom, Sign } from './nearby';
export { Beacon } from './nearby';
