import * as THREE from 'three';
import { send } from './send';

/** From how many on it is worth drawing them at once. */
const ENOUGH = 4;
/** How many corners one may have at most. What is larger is rarely there twice, and comparing it takes time. */
const LARGE = 6000;

/** One thing with a place of its own. It stands on the stage by itself until there are enough that look the same. */
export interface One { mesh: THREE.Mesh; /** What it is made of: those with the same may be drawn at once. */ kind: string }

const PARTS = ['position', 'normal', 'uv', 'color'];
const array = (g: THREE.BufferGeometry, name: string): Float32Array => g.attributes[name].array as Float32Array;
const like = (a: THREE.BufferGeometry, b: THREE.BufferGeometry): boolean => {
  for (const k of PARTS) {
    const x = array(a, k), y = array(b, k);
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  }
  return true;
};
/** Seldom the same for two different ones. A look here and there is enough, as `like` has the last word. */
const sum = (g: THREE.BufferGeometry): number => {
  let h = 7;
  for (const k of PARTS) { const a = array(g, k), by = Math.max(1, Math.floor(a.length / 97)); for (let i = 0; i < a.length; i += by) h = (Math.imul(h, 31) + Math.round(a[i] * 4096)) | 0; }
  return h;
};

/** Things that look the same and share one shape. */
class Kin {
  readonly all: One[] = [];
  crowd: THREE.InstancedMesh | null = null;
  /** Something about one of them is new. */
  stale = false;
  /** Where those stand that are not hidden, how far each reaches (its middle and how far around) and whether the eyes see it. */
  places = new Float32Array(0);
  reach = new Float32Array(0);
  seen = new Uint8Array(0);
  /** How many are not hidden, and how many of those the eyes see. They come first on the card, the others only throw shadows. */
  n = 0;
  inView = 0;
  constructor(readonly key: string, readonly shape: THREE.BufferGeometry) {}
}

/** Draws at once what is there many times, although each was made by itself. Nobody who puts things on the stage has to know. */
export class Same {
  private kin = new Map<string, Kin[]>();
  private of = new Map<One, Kin>();
  private stale = new Set<Kin>();
  private crowds = new Set<Kin>();
  private view = new THREE.Frustum();
  private ball = new THREE.Sphere();
  private m = new THREE.Matrix4();

  constructor(private scene: THREE.Scene) {}

  /** Puts one on the stage that has just got its shape. */
  join(one: One): void {
    const g = one.mesh.geometry, corners = g.attributes.position?.count ?? 0;
    if (!corners || corners > LARGE) { this.scene.add(one.mesh); return; }
    const key = `${one.kind} ${corners} ${sum(g)}`, near = this.kin.get(key) ?? [];
    let kin = near.find((k) => like(k.shape, g));
    if (!kin) { near.push(kin = new Kin(key, g)); this.kin.set(key, near); }
    // One shape is enough for all of them.
    if (kin.shape !== g) { g.dispose(); one.mesh.geometry = kin.shape; }
    kin.all.push(one);
    this.of.set(one, kin);
    if (kin.crowd || kin.all.length >= ENOUGH) {
      if (!kin.crowd) for (const o of kin.all) this.scene.remove(o.mesh);
      if (!kin.crowd || kin.crowd.instanceMatrix.count < kin.all.length) this.grow(kin);
      this.touch(one);
    } else this.scene.add(one.mesh);
  }
  /** Takes one off the stage. It keeps no shape: it is given another, or gone. */
  leave(one: One): void {
    this.scene.remove(one.mesh);
    const kin = this.of.get(one);
    if (!kin) { one.mesh.geometry.dispose(); return; }
    this.of.delete(one);
    kin.all.splice(kin.all.indexOf(one), 1);
    one.mesh.geometry = new THREE.BufferGeometry();
    if (kin.all.length) { if (kin.crowd) { kin.stale = true; this.stale.add(kin); } return; }
    if (kin.crowd) this.end(kin.crowd);
    this.crowds.delete(kin);
    kin.shape.dispose();
    this.stale.delete(kin);
    const near = this.kin.get(kin.key)!.filter((k) => k !== kin);
    if (near.length) this.kin.set(kin.key, near); else this.kin.delete(kin.key);
  }
  /** One has moved, or is hidden or shown. */
  touch(one: One): void {
    const kin = this.of.get(one);
    if (kin?.crowd && !kin.stale) { kin.stale = true; this.stale.add(kin); }
  }
  /** Before a picture. What the camera does not see is not drawn, as if each still stood by itself. */
  ready(camera: THREE.Camera): void {
    for (const kin of this.stale) this.gather(kin);
    if (this.crowds.size) {
      camera.updateMatrixWorld();
      this.view.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const kin of this.crowds) this.pick(kin);
    }
    for (const kin of this.stale) kin.stale = false;
    this.stale.clear();
  }
  /** Where each is now. */
  private gather(kin: Kin): void {
    kin.shape.boundingSphere ?? kin.shape.computeBoundingSphere();
    let n = 0;
    for (const { mesh } of kin.all) {
      if (!mesh.visible) continue;
      mesh.updateMatrix();
      mesh.matrix.toArray(kin.places, n * 16);
      this.ball.copy(kin.shape.boundingSphere!).applyMatrix4(mesh.matrix);
      const { x, y, z } = this.ball.center;
      kin.reach.set([x, y, z, this.ball.radius], n++ * 4);
    }
    kin.n = n;
  }
  /** Brings them to the card, those that are seen first, if that is no longer as it was. */
  private pick(kin: Kin): void {
    const { places, reach, seen, n } = kin, crowd = kin.crowd!, planes = this.view.planes;
    let other = kin.stale, inView = 0;
    for (let i = 0; i < n; i++) {
      const j = i * 4, x = reach[j], y = reach[j + 1], z = reach[j + 2], r = -reach[j + 3];
      let see = 1;
      for (const { normal: o, constant } of planes) if (o.x * x + o.y * y + o.z * z + constant < r) { see = 0; break; }
      if (seen[i] !== see) { seen[i] = see; other = true; }
      inView += see;
    }
    if (!other) return;
    const to = crowd.instanceMatrix.array;
    for (let i = 0, a = 0, b = inView; i < n; i++) for (let k = i * 16, end = k + 16, t = (seen[i] ? a++ : b++) * 16; k < end;) to[t++] = places[k++];
    crowd.count = kin.inView = inView;
    crowd.visible = crowd.castShadow ? n > 0 : inView > 0;
    if (n) send(crowd.instanceMatrix, n);
  }
  private grow(kin: Kin): void {
    const { mesh } = kin.all[0];
    if (kin.crowd) this.end(kin.crowd);
    const crowd = kin.crowd = new THREE.InstancedMesh(kin.shape, (mesh.material as THREE.Material).clone(), Math.max(16, kin.all.length * 2)), room = crowd.instanceMatrix.count;
    kin.places = new Float32Array(room * 16);
    kin.reach = new Float32Array(room * 4);
    kin.seen = new Uint8Array(room);
    crowd.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    crowd.castShadow = mesh.castShadow;
    crowd.receiveShadow = mesh.receiveShadow;
    crowd.frustumCulled = false;
    // What stands behind somebody still throws its shadow to where they look.
    crowd.onBeforeShadow = () => { crowd.count = kin.n; };
    crowd.onAfterShadow = () => { crowd.count = kin.inView; };
    this.crowds.add(kin);
    this.scene.add(crowd);
    kin.stale = true;
    this.stale.add(kin);
  }
  private end(crowd: THREE.InstancedMesh): void { this.scene.remove(crowd); crowd.dispose(); (crowd.material as THREE.Material).dispose(); }
}
