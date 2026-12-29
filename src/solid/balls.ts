import * as THREE from 'three';
import type { Stage } from './stage';

/**
 * Smooth, shiny balls that roll, each with a picture of its own around it: numbers, stripes, patches.
 * A picture is twice as wide as it is high and wraps around the ball once. What is in the middle of it
 * looks to the right at first, and what is a quarter of the way along looks at the camera.
 */
export class Balls {
  private meshes: THREE.Mesh[];
  private shape: THREE.SphereGeometry;
  private a = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();

  /** One ball for each picture. Several may share one. `shine` is how bright the light shows on them, 0 to 1. */
  constructor(private stage: Stage, radius: number, pictures: HTMLCanvasElement[], shine = 0.6) {
    this.shape = new THREE.SphereGeometry(radius, 32, 20);
    const skins = new Map<HTMLCanvasElement, THREE.MeshPhongMaterial>();
    for (const c of pictures) {
      if (skins.has(c)) continue;
      const map = new THREE.CanvasTexture(c);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 4;
      skins.set(c, new THREE.MeshPhongMaterial({ map, shininess: 90, specular: new THREE.Color(shine, shine, shine) }));
    }
    this.meshes = pictures.map((c) => { const m = new THREE.Mesh(this.shape, skins.get(c)); m.visible = false; stage.scene.add(m); return m; });
  }
  /** Moves the middle of one there and shows it. */
  at(i: number, x: number, y: number, z: number): void { const m = this.meshes[i]; m.position.set(x, y, z); m.visible = true; }
  hide(i: number): void { this.meshes[i].visible = false; }
  /** Turns one on from how it lies now: its spin around the three axes in radians per second, for so many seconds. */
  roll(i: number, wx: number, wy: number, wz: number, secs: number): void {
    const w = Math.hypot(wx, wy, wz);
    if (w * secs > 1e-6) this.meshes[i].quaternion.premultiply(this.q.setFromAxisAngle(this.a.set(wx / w, wy / w, wz / w), w * secs)).normalize();
  }
  /** Lays one down in a certain way, in radians: first tipped around x, then turned around the upright axis. */
  lay(i: number, tip: number, turn: number): void { this.meshes[i].quaternion.setFromEuler(this.e.set(tip, turn, 0, 'YXZ')); }
  dispose(): void {
    for (const m of this.meshes) { this.stage.scene.remove(m); const k = m.material as THREE.MeshPhongMaterial; k.map?.dispose(); k.dispose(); }
    this.shape.dispose();
  }
}
