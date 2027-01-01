import * as THREE from 'three';
import type { Spot } from './atlas';

/** What a face shows: a colour, or a picture of the atlas. */
export type Side = string | Spot;

/** Where a group stands, how it is turned and how large it is. `yaw` 0 leaves it looking towards -z and a quarter turn looks right, `pitch` lifts its front, `roll` tips it to its right. */
export interface Place {
  x?: number; y?: number; z?: number; yaw?: number; pitch?: number; roll?: number;
  /** For all of it, or across, up and along. A negative one makes it a mirror picture. */
  size?: number | [number, number, number];
}
/** What the sides of a `block` show where they are not like the rest. South is towards the camera. null leaves one out. */
export interface Sides { south?: Side | null; east?: Side | null; north?: Side | null; west?: Side | null; top?: Side | null; bottom?: Side | null }
export interface Tube {
  /** How thick it is at the far end, 0 for a cone. As at the near end if left out. */
  tip?: number;
  /** How many sides it has, 16 if left out: 6 for a honeycomb. */
  sides?: number;
  /** The colours of the flat ends, null leaves one out. As the rest if left out, or white with a picture around it. */
  start?: string | null; end?: string | null;
  /** Turns it around itself, in radians. At 0 it has a corner to the right (at the near side, if it lies from left to right). */
  turn?: number;
  /** Pulls it apart this much to both sides of where that corner is: a table top with round ends. */
  long?: number;
}

/** Numbers that are written down one after the other, for the graphics card. Plain lists of them, filled anew each time a wall broke, were the most rubbish of all in a large game. */
class Row {
  private all = new Float32Array(0);
  private n = 0;
  private again = false;
  add(a: number, b: number): void { if (this.n + 2 > this.all.length) this.grow(); this.all[this.n++] = a; this.all[this.n++] = b; }
  add3(a: number, b: number, c: number): void { if (this.n + 3 > this.all.length) this.grow(); this.all[this.n++] = a; this.all[this.n++] = b; this.all[this.n++] = c; }
  private grow(): void { const was = this.all; this.all = new Float32Array(Math.max(192, was.length * 2)); this.all.set(was); }
  copy(): Float32Array { return this.all.slice(0, this.n); }
  /** Whoever builds only once gives the room back, and whoever builds again keeps it. */
  clear(): void { if (!this.n) return; this.n = 0; if (!this.again) this.all = new Float32Array(0); this.again = true; }
}
/** In which order the corners make triangles, and the other way around for a mirror. */
const THREE_ = [0, 1, 2], THREE_BACK = [2, 1, 0], FOUR = [0, 1, 2, 0, 2, 3], FOUR_BACK = [3, 2, 0, 2, 1, 0];

/**
 * Boxes, tubes and faces put together one by one, for whatever is welded into one piece afterwards. A model is a function that is
 * given one of these and adds its parts, so the same one works for `Shapes` and for `Copies`.
 */
export class Faces {
  private pos = new Row();
  private nor = new Row();
  private uv = new Row();
  private col = new Row();
  private tint = new THREE.Color();
  private tinted = '';
  /** The four corners of a face, three numbers each. */
  private ends = new Float64Array(12);
  /** The group that is being built, if there is one. */
  private within: THREE.Matrix4 | null = null;
  private bend = new THREE.Matrix3();
  private v = new THREE.Vector3();

  /** A box from its least corner. The sides are south (towards the camera), east, north, west and top; null leaves one out. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, s: Side | null, e: Side | null, n: Side | null, o: Side | null, top: Side | null): void {
    const X = x + w, Y = y + h, Z = z + d;
    if (s !== null) { this.wall(x, Z, X, Z, y, Y); this.lay(0, 0, 1, s, false); }
    if (e !== null) { this.wall(X, Z, X, z, y, Y); this.lay(1, 0, 0, e, false); }
    if (n !== null) { this.wall(X, z, x, z, y, Y); this.lay(0, 0, -1, n, false); }
    if (o !== null) { this.wall(x, z, x, Z, y, Y); this.lay(-1, 0, 0, o, false); }
    if (top !== null) {
      const { ends: at } = this;
      at[0] = at[9] = x; at[3] = at[6] = X; at[1] = at[4] = at[7] = at[10] = Y; at[2] = at[5] = Z; at[8] = at[11] = z;
      this.lay(0, 1, 0, top, false);
    }
  }
  /** The corners of an upright face from one place on the ground to another. */
  private wall(x: number, z: number, x2: number, z2: number, y: number, y2: number): void {
    const { ends: at } = this;
    at[0] = at[9] = x; at[3] = at[6] = x2; at[1] = at[4] = y; at[7] = at[10] = y2; at[2] = at[11] = z; at[5] = at[8] = z2;
  }
  /** A box by its middle, closed all around, with the colour or picture of `side` wherever `but` says nothing else. */
  block(x: number, y: number, z: number, w: number, h: number, d: number, side: Side, but: Sides = {}): void {
    const { south = side, east = side, north = side, west = side, top = side, bottom = side } = but, X = x + w / 2, Z = z + d / 2;
    x -= w / 2; y -= h / 2; z -= d / 2;
    this.box(x, y, z, w, h, d, south, east, north, west, top);
    if (bottom !== null) this.face([x, y, z], [X, y, z], [X, y, Z], [x, y, Z], [0, -1, 0], bottom);
  }
  /** Something round from one place to another, `r` thick from its middle: a pole, a barrel, a disc, a cone. A picture goes around it once. */
  tube(from: number[], to: number[], r: number, side: Side, { tip = r, sides = 16, start, end, turn = 0, long = 0 }: Tube = {}): void {
    const d = new THREE.Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    if (!d.lengthSq()) return;
    d.normalize();
    // `u` is where the first corner is, `v` a quarter further.
    const u = Math.abs(d.x) > 0.999 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0), ring: [number, number, number][] = [];
    u.addScaledVector(d, -u.dot(d)).normalize();
    const v = new THREE.Vector3().crossVectors(u, d), plain = typeof side === 'string';
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2 + turn, c = Math.cos(a), s = Math.sin(a), way = Math.sign(Math.round(c * 1e6));
      // A corner right in the middle is there twice when the halves are pulled apart.
      if (long && !way) for (const k of s > 0 ? [1, -1] : [-1, 1]) ring.push([c, s, k * long]); else ring.push([c, s, way * long]);
    }
    const n = ring.length - 1, at = ([c, s, k]: number[], r: number, p: number[]): number[] => [p[0] + u.x * (c * r + k) + v.x * s * r, p[1] + u.y * (c * r + k) + v.y * s * r, p[2] + u.z * (c * r + k) + v.z * s * r];
    const near = ring.map((k) => at(k, r, from)), far = ring.map((k) => at(k, tip, to));
    for (let i = 0; i < n; i++) {
      const j = i + 1, look = plain ? side : { ...side, l: side.r + ((side.l - side.r) * j) / n, r: side.r + ((side.l - side.r) * i) / n };
      if (tip || long) this.slope([near[j], near[i], far[i], far[j]], look); else this.slope([near[j], near[i], to], look);
    }
    const cap = (p: number[][], r: number, normal: number[], color: string | null): void => { if (color !== null && (r || long)) for (let i = 1; i < n - 1; i++) this.face(p[0], p[i], p[i + 1], p[i + 1], normal, color); };
    cap(near, r, [-d.x, -d.y, -d.z], start === undefined ? plain ? side : '#fff' : start);
    cap(far.reverse(), tip, [d.x, d.y, d.z], end === undefined ? plain ? side : '#fff' : end);
  }
  /**
   * A face of three or four corners at any slant, which finds out by itself which way it looks. They go around to the left as seen
   * from the front, from the lower left one on. Or say with `towards` roughly which way it looks, and they may go either way around.
   */
  slope(corners: number[][], side: Side, towards?: number[]): void {
    const across = (a: number[], b: number[], c: number[]): number[] => {
      const [x, y, z] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], [u, v, w] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      return [y * w - z * v, z * u - x * w, x * v - y * u];
    };
    const [a, b, c, d = c] = corners;
    let n = across(a, b, c), l = Math.hypot(...n);
    // Two corners may be in one place, and the other half says it then.
    if (l < 1e-9) { n = across(a, c, d); l = Math.hypot(...n); }
    if (!l) return;
    n = n.map((k) => k / l);
    if (towards && n[0] * towards[0] + n[1] * towards[1] + n[2] * towards[2] < 0) { const [p, q, s, t = s] = [...corners].reverse(); this.face(p, q, s, t, n.map((k) => -k), side); } else this.face(a, b, c, d, n, side);
  }
  /**
   * Whatever `build` adds is counted from there and turned and sized as one: a wheel of a car, a house of a street. Groups may be
   * inside each other. For what goes on moving, use `Copies` or a `Shapes` of its own.
   */
  group({ x = 0, y = 0, z = 0, yaw = 0, pitch = 0, roll = 0, size = 1 }: Place, build: () => void): void {
    const was = this.within, s = typeof size === 'number' ? [size, size, size] : size;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, -yaw, -roll, 'YXZ')), new THREE.Vector3(...s));
    this.enter(was ? m.premultiply(was) : m);
    try { build(); } finally { this.enter(was); }
  }
  private enter(m: THREE.Matrix4 | null): void { this.within = m; if (m) this.bend.getNormalMatrix(m); }
  /** Where a place of the group that is being built is outside of all groups. */
  outside(x: number, y: number, z: number): [number, number, number] { return this.within ? this.v.set(x, y, z).applyMatrix4(this.within).toArray() : [x, y, z]; }
  /** One face by its corners: lower left, lower right, upper right, upper left, as seen from the front. */
  face(a: number[], b: number[], c: number[], d: number[], normal: number[], side: Side): void {
    const { ends: at } = this;
    for (let k = 0; k < 3; k++) { at[k] = a[k]; at[k + 3] = b[k]; at[k + 6] = c[k]; at[k + 9] = d[k]; }
    this.lay(normal[0], normal[1], normal[2], side, c === d);
  }
  /** The face whose corners are in `ends`. Of `three` the last one does not count. */
  private lay(nx: number, ny: number, nz: number, side: Side, three: boolean): void {
    const { ends: at, v, tint, pos, nor, uv, col, within: base } = this, spot = typeof side === 'string' ? null : side, color = spot ? '#fff' : (side as string);
    if (this.tinted !== color) { tint.set(color); this.tinted = color; }
    let order = three ? THREE_ : FOUR;
    if (base) {
      v.set(nx, ny, nz).applyNormalMatrix(this.bend);
      nx = v.x; ny = v.y; nz = v.z;
      // In a mirror they go around the other way.
      if (base.determinant() < 0) order = three ? THREE_BACK : FOUR_BACK;
    }
    for (let i = 0; i < order.length; i++) {
      const k = order[i], n = k * 3;
      if (base) { v.set(at[n], at[n + 1], at[n + 2]).applyMatrix4(base); pos.add3(v.x, v.y, v.z); } else pos.add3(at[n], at[n + 1], at[n + 2]);
      nor.add3(nx, ny, nz);
      // A plain face looks at a white spot, which the lower right corner of every atlas is.
      if (spot) uv.add(k === 1 || k === 2 ? spot.r : spot.l, 1 - (k < 2 ? spot.b : spot.t)); else uv.add(0.9999, 1 - 0.9999);
      col.add3(tint.r, tint.g, tint.b);
    }
  }
  clear(): void { this.pos.clear(); this.nor.clear(); this.uv.clear(); this.col.clear(); }
  /** @internal */ geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), put = (name: string, a: Row, n: number): void => { g.setAttribute(name, new THREE.BufferAttribute(a.copy(), n)); };
    put('position', this.pos, 3); put('normal', this.nor, 3); put('uv', this.uv, 2); put('color', this.col, 3);
    return g;
  }
}
