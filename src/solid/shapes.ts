import * as THREE from 'three';
import type { Atlas } from './atlas';
import { Faces } from './faces';
import type { Stage } from './stage';

/**
 * Everything that stands still, welded into one piece, or one thing that moves as a whole. Add boxes and faces, then `weld`. To change
 * something, `clear`, add all of it again and `weld`. Keep what changes apart from what does not.
 */
export class Shapes extends Faces {
  private mesh: THREE.Mesh;

  /**
   * `shade` is whether it throws a shadow and shows those of others. One that is not `lit` has its
   * own colours everywhere, and the haze does not reach one that is not `hazy`.
   */
  constructor(private stage: Stage, atlas: Atlas | null, private shade = true, { lit = true, hazy = true } = {}) {
    super();
    const o = { vertexColors: true, map: atlas?.map ?? null, fog: hazy };
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), lit ? new THREE.MeshLambertMaterial(o) : new THREE.MeshBasicMaterial(o));
    this.mesh.castShadow = this.mesh.receiveShadow = shade;
    stage.scene.add(this.mesh);
  }

  weld(): void {
    this.mesh.geometry.dispose();
    this.mesh.geometry = this.geometry();
    this.moved();
  }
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
