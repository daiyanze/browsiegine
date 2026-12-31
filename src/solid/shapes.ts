import * as THREE from 'three';
import type { Atlas } from './atlas';
import { Faces } from './faces';
import type { One } from './same';
import type { Stage } from './stage';

/**
 * Everything that stands still, welded into one piece, or one thing that moves as a whole. Add boxes and faces, then `weld`. To change
 * something, `clear`, add all of it again and `weld`. Keep what changes apart from what does not.
 */
export class Shapes extends Faces {
  private mesh: THREE.Mesh;
  /** @internal */ readonly one: One;

  /**
   * `shade` is whether it throws a shadow and shows those of others. One that is not `lit` has its
   * own colours everywhere, and the haze does not reach one that is not `hazy`.
   *
   * Where several look the same, they are drawn at once by themselves. For a crowd, `Copies` is still less work.
   */
  constructor(private stage: Stage, atlas: Atlas | null, private shade = true, { lit = true, hazy = true } = {}) {
    super();
    const o = { vertexColors: true, map: atlas?.map ?? null, fog: hazy };
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), lit ? new THREE.MeshLambertMaterial(o) : new THREE.MeshBasicMaterial(o));
    this.mesh.castShadow = this.mesh.receiveShadow = shade;
    this.one = { mesh: this.mesh, kind: `${shade} ${lit} ${hazy} ${atlas?.map.id}` };
    stage.scene.add(this.mesh);
  }

  weld(): void {
    this.stage.same.leave(this.one);
    this.mesh.geometry = this.geometry();
    if (this.alone) this.stage.scene.add(this.mesh); else this.stage.same.join(this.one);
    this.moved();
  }
  /** Draws it lower or higher than it is. */
  stretch(y: number): void { this.mesh.scale.y = y; this.moved(); }
  /** Moves all of it so that its origin is there. Better without `shade`, or the shadows are worked out anew each time. */
  at(x: number, y: number, z: number, size = 1): void { this.mesh.position.set(x, y, z); this.mesh.scale.setScalar(size); this.moved(); }
  /** Turns all of it around its origin, as `Stage.look` turns somebody's eyes: what lies towards -z then points that way. */
  aim(yaw: number, pitch = 0): void { this.mesh.rotation.set(pitch, -yaw, 0, 'YXZ'); this.moved(); }
  /** Lets a lit one shine by itself in a colour, 0 to 1. */
  glow(color: string, much: number): void {
    // It no longer looks like the others, now or when they change.
    if (!this.alone) { this.alone = true; if (this.mesh.geometry.attributes.position) { const g = this.mesh.geometry.clone(); this.stage.same.leave(this.one); this.mesh.geometry = g; this.stage.scene.add(this.mesh); } }
    (this.mesh.material as THREE.MeshLambertMaterial).emissive?.set(color).multiplyScalar(much);
  }
  private alone = false;
  private moved(): void { this.stage.same.touch(this.one); if (this.shade) this.stage.shadowsChanged(); }
  set visible(on: boolean) { if (this.mesh.visible === on) return; this.mesh.visible = on; this.stage.same.touch(this.one); }
  dispose(): void { this.stage.same.leave(this.one); (this.mesh.material as THREE.Material).dispose(); }
}
