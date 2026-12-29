import * as THREE from 'three';
import type { Atlas, Spot } from './atlas';
import type { Stage } from './stage';

/** What a face shows: a colour, or a picture of the atlas. */
export type Side = string | Spot;

/**
 * Everything that stands still, welded into one piece, or one thing that moves as a whole. Add boxes and faces, then `weld`. To change
 * something, `clear`, add all of it again and `weld`. Keep what changes apart from what does not.
 */
export class Shapes {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private mesh: THREE.Mesh;
  private tint = new THREE.Color();

  /**
   * `shade` is whether it throws a shadow and shows those of others. One that is not `lit` has its
   * own colours everywhere, and the haze does not reach one that is not `hazy`.
   */
  constructor(private stage: Stage, atlas: Atlas | null, private shade = true, { lit = true, hazy = true } = {}) {
    const o = { vertexColors: true, map: atlas?.map ?? null, fog: hazy };
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), lit ? new THREE.MeshLambertMaterial(o) : new THREE.MeshBasicMaterial(o));
    this.mesh.castShadow = this.mesh.receiveShadow = shade;
    stage.scene.add(this.mesh);
  }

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
  weld(): void {
    const g = new THREE.BufferGeometry(), put = (name: string, a: number[], n: number): void => { g.setAttribute(name, new THREE.Float32BufferAttribute(a, n)); };
    put('position', this.pos, 3); put('normal', this.nor, 3); put('uv', this.uv, 2); put('color', this.col, 3);
    this.mesh.geometry.dispose();
    this.mesh.geometry = g;
    this.moved();
  }
  clear(): void { this.pos = []; this.nor = []; this.uv = []; this.col = []; }
  /** Draws it lower or higher than it is. */
  stretch(y: number): void { this.mesh.scale.y = y; this.moved(); }
  /** Moves all of it so that its origin is there. Better without `shade`, or the shadows are worked out anew each time. */
  at(x: number, y: number, z: number, size = 1): void { this.mesh.position.set(x, y, z); this.mesh.scale.setScalar(size); this.moved(); }
  /** Turns all of it around its origin, as `Stage.look` turns somebody's eyes: what lies towards -z then points that way. */
  aim(yaw: number, pitch = 0): void { this.mesh.rotation.set(pitch, -yaw, 0, 'YXZ'); this.moved(); }
  /** Lets a lit one shine by itself in a colour, 0 to 1. */
  glow(color: string, much: number): void { (this.mesh.material as THREE.MeshLambertMaterial).emissive?.set(color).multiplyScalar(much); }
  private moved(): void { if (this.shade) this.stage.shadowsChanged(); }
  set visible(on: boolean) { this.mesh.visible = on; }
  dispose(): void { this.stage.scene.remove(this.mesh); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
