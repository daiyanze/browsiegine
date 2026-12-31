import * as THREE from 'three';
import type { Atlas } from './atlas';
import { Faces } from './faces';
import { send } from './send';
import type { Stage } from './stage';

/**
 * One thing welded from boxes and faces that is there many times, each turned its own way: ships,
 * gun turrets, trees. Add the parts and `weld` once. Then, for every picture, call `begin`, `put`
 * for each, `end`. All of them are drawn at once.
 */
export class Copies extends Faces {
  private mesh: THREE.InstancedMesh;
  private n = 0;
  private m = new THREE.Matrix4();
  private held = new THREE.Matrix4();
  private base: THREE.Matrix4 | null = null;
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private tints = new Map<string, THREE.Color>();
  /** As in `Blocks`. */
  private was: string[] = [];
  private repainted = false;
  private peak = 0;

  /** With `shade` they throw shadows and show those of others, and the shadows are worked out anew for every picture. */
  constructor(private stage: Stage, atlas: Atlas | null, private most: number, private shade = false) {
    super();
    this.mesh = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, map: atlas?.map ?? null }), most);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color());
    this.mesh.castShadow = this.mesh.receiveShadow = shade;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    stage.scene.add(this.mesh);
  }
  weld(): void { this.mesh.geometry.dispose(); this.mesh.geometry = this.geometry(); this.clear(); }
  begin(): void { this.n = 0; this.base = null; }
  /** What is put from now on belongs to one thing that stands there, as with `Blocks`: the turrets of a ship. Without anything, places are those of the world again. */
  frame(x?: number, y = 0, z = 0, yaw = 0, pitch = 0, roll = 0): void { this.base = x === undefined ? null : this.pose(this.held, x, y, z, yaw, pitch, roll, 1); }
  /** One of them, with its origin there. `yaw` 0 looks up the map and a quarter turn right, `pitch` lifts its front, `roll` tips it to its right. `tint` darkens or colours it. More than there is room for are left out. */
  put(x: number, y: number, z: number, yaw = 0, pitch = 0, roll = 0, size = 1, tint = '#fff'): void {
    if (this.n >= this.most) return;
    this.pose(this.m, x, y, z, yaw, pitch, roll, size);
    if (this.base) this.m.premultiply(this.base);
    if (this.was[this.n] !== tint) {
      let c = this.tints.get(tint);
      if (!c) this.tints.set(tint, (c = new THREE.Color(tint)));
      this.mesh.setColorAt(this.n, c);
      this.was[this.n] = tint;
      this.repainted = true;
    }
    this.mesh.setMatrixAt(this.n++, this.m);
  }
  private pose(m: THREE.Matrix4, x: number, y: number, z: number, yaw: number, pitch: number, roll: number, size: number): THREE.Matrix4 {
    return m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(pitch, -yaw, -roll, 'YXZ')), this.s.set(size, size, size));
  }
  end(): void {
    const { mesh } = this, was = mesh.count;
    mesh.count = this.n;
    mesh.visible = this.n > 0;
    if (this.n) {
      this.peak = Math.max(this.peak, this.n);
      send(mesh.instanceMatrix, this.n);
      if (this.repainted) send(mesh.instanceColor!, this.peak);
      this.repainted = false;
    }
    if (this.shade && (this.n || was)) this.stage.shadowsChanged();
  }
  dispose(): void { this.stage.scene.remove(this.mesh); this.mesh.dispose(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
