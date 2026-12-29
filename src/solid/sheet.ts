import * as THREE from 'three';
import type { Stage } from './stage';

/** One picture that lies on the ground: the ground itself, or something painted anew all the time. */
export class Sheet {
  private mesh: THREE.Mesh;
  private map: THREE.CanvasTexture;

  /** `lit` takes light and shadows. One that is not may be seen through and is painted often. */
  constructor(private stage: Stage, readonly canvas: HTMLCanvasElement, w: number, d: number, lit = true) {
    this.map = new THREE.CanvasTexture(canvas);
    this.map.colorSpace = THREE.SRGBColorSpace;
    if (lit) this.map.anisotropy = 8; else { this.map.generateMipmaps = false; this.map.minFilter = THREE.LinearFilter; }
    const o = { map: this.map };
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), lit ? new THREE.MeshLambertMaterial(o) : new THREE.MeshBasicMaterial({ ...o, transparent: true, depthWrite: false }));
    this.mesh.receiveShadow = lit;
    stage.scene.add(this.mesh);
  }
  /** Moves its middle there. */
  at(x: number, y: number, z: number): void { this.mesh.position.set(x, y, z); }
  /** After painting on the canvas. */
  changed(): void { this.map.needsUpdate = true; }
  set visible(on: boolean) { this.mesh.visible = on; }
  dispose(): void { this.stage.scene.remove(this.mesh); this.map.dispose(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
