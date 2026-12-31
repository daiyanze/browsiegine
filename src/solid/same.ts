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
const like = (a: THREE.BufferGeometry, b: THREE.BufferGeometry): boolean => PARTS.every((k) => { const x = array(a, k), y = array(b, k); return x.length === y.length && x.every((v, i) => v === y[i]); });
/** Nearly the same for no two different ones. */
const sum = (g: THREE.BufferGeometry): number => {
  let h = 7;
  for (const k of PARTS) for (const v of array(g, k)) h = (Math.imul(h, 31) + Math.round(v * 4096)) | 0;
  return h;
};

/** Things that look the same and share one shape. */
class Kin {
  readonly all: One[] = [];
  crowd: THREE.InstancedMesh | null = null;
  /** Something about one of them is new. */
  stale = false;
  constructor(readonly key: string, readonly shape: THREE.BufferGeometry) {}
}

/** Draws at once what is there many times, although each was made by itself. Nobody who puts things on the stage has to know. */
export class Same {
  private kin = new Map<string, Kin[]>();
  private of = new Map<One, Kin>();
  private stale = new Set<Kin>();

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
  /** Before a picture. */
  ready(): void {
    for (const kin of this.stale) {
      const crowd = kin.crowd!, to = crowd.instanceMatrix.array as Float32Array;
      let n = 0;
      for (const { mesh } of kin.all) {
        if (!mesh.visible) continue;
        mesh.updateMatrix();
        mesh.matrix.toArray(to, n++ * 16);
      }
      crowd.count = n;
      crowd.visible = n > 0;
      if (n) send(crowd.instanceMatrix, n);
      kin.stale = false;
    }
    this.stale.clear();
  }
  private grow(kin: Kin): void {
    const { mesh } = kin.all[0];
    if (kin.crowd) this.end(kin.crowd);
    const crowd = kin.crowd = new THREE.InstancedMesh(kin.shape, (mesh.material as THREE.Material).clone(), Math.max(16, kin.all.length * 2));
    crowd.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    crowd.castShadow = mesh.castShadow;
    crowd.receiveShadow = mesh.receiveShadow;
    crowd.frustumCulled = false;
    this.scene.add(crowd);
    kin.stale = true;
    this.stale.add(kin);
  }
  private end(crowd: THREE.InstancedMesh): void { this.scene.remove(crowd); crowd.dispose(); (crowd.material as THREE.Material).dispose(); }
}
