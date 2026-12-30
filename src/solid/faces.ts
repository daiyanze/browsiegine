import * as THREE from 'three';
import type { Spot } from './atlas';

/** What a face shows: a colour, or a picture of the atlas. */
export type Side = string | Spot;

/** Boxes and faces put together one by one, for whatever is welded into one piece afterwards. */
export class Faces {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private tint = new THREE.Color();

  /** A box from its least corner. The sides are south (towards the camera), east, north, west and top; null leaves one out. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, s: Side | null, e: Side | null, n: Side | null, o: Side | null, top: Side | null): void {
    const X = x + w, Y = y + h, Z = z + d;
    if (s !== null) this.face([x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z], [0, 0, 1], s);
    if (e !== null) this.face([X, y, Z], [X, y, z], [X, Y, z], [X, Y, Z], [1, 0, 0], e);
    if (n !== null) this.face([X, y, z], [x, y, z], [x, Y, z], [X, Y, z], [0, 0, -1], n);
    if (o !== null) this.face([x, y, z], [x, y, Z], [x, Y, Z], [x, Y, z], [-1, 0, 0], o);
    if (top !== null) this.face([x, Y, Z], [X, Y, Z], [X, Y, z], [x, Y, z], [0, 1, 0], top);
  }
  /** One face by its corners: lower left, lower right, upper right, upper left, as seen from the front. */
  face(a: number[], b: number[], c: number[], d: number[], normal: number[], side: Side): void {
    const plain = typeof side === 'string', s = plain ? null : side;
    this.tint.set(plain ? side : '#fff');
    for (const [p, u, v] of [[a, s?.l, s?.b], [b, s?.r, s?.b], [c, s?.r, s?.t], [a, s?.l, s?.b], [c, s?.r, s?.t], [d, s?.l, s?.t]] as [number[], number?, number?][]) {
      this.pos.push(...p);
      this.nor.push(...normal);
      // A plain face looks at a white spot, which the lower right corner of every atlas is.
      this.uv.push(u ?? 0.9999, 1 - (v ?? 0.9999));
      this.col.push(this.tint.r, this.tint.g, this.tint.b);
    }
  }
  clear(): void { this.pos = []; this.nor = []; this.uv = []; this.col = []; }
  /** @internal */ geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), put = (name: string, a: number[], n: number): void => { g.setAttribute(name, new THREE.Float32BufferAttribute(a, n)); };
    put('position', this.pos, 3); put('normal', this.nor, 3); put('uv', this.uv, 2); put('color', this.col, 3);
    return g;
  }
}
