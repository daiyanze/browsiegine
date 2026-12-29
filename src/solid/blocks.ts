import * as THREE from 'three';
import type { Stage } from './stage';

/**
 * A crowd of plain boxes that move, drawn at once: bits, tracers, smoke, poles. For every picture
 * call `begin`, then `put` for each, then `end`.
 */
export class Blocks {
  private mesh: THREE.InstancedMesh;
  private n = 0;
  private m = new THREE.Matrix4();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private s = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private known = new Map<string, THREE.Color>();
  private up = new THREE.Vector3(0, 0, 1);

  /** How solid each one is, where they fade one by one. */
  private fades: THREE.InstancedBufferAttribute | null = null;

  /** `lit` ones take light and shade, the others glow. `opacity` is for all of them. With `fading`, each has a `fade` of its own as well. `round` ones are balls. */
  constructor(private stage: Stage, private most: number, lit = true, opacity = 1, { fading = false, round = false } = {}) {
    const through = opacity < 1 || fading, o = { transparent: through, opacity, depthWrite: !through };
    const g = round ? new THREE.SphereGeometry(0.5, 12, 8) : new THREE.BoxGeometry(1, 1, 1), mat = lit ? new THREE.MeshLambertMaterial(o) : new THREE.MeshBasicMaterial(o);
    if (fading) {
      this.fades = new THREE.InstancedBufferAttribute(new Float32Array(most), 1).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('fade', this.fades);
      mat.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float fade; varying float vFade;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = fade;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFade;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vFade;');
      };
      mat.customProgramCacheKey = () => 'fading blocks';
    }
    this.mesh = new THREE.InstancedMesh(g, mat, most);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color());
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.boundingSphere = new THREE.Sphere();
    // What one looks through comes after the people behind it, which hide it by themselves where they are nearer.
    if (fading) this.mesh.renderOrder = 3;
    stage.scene.add(this.mesh);
  }
  begin(): void { this.n = 0; }
  /** A box by its middle and size, turned around the upright axis. More than there is room for are left out. */
  put(x: number, y: number, z: number, w: number, h: number, d: number, color: string, turn = 0, fade = 1): void {
    if (this.n >= this.most) return;
    this.m.compose(this.a.set(x, y, z), this.q.setFromEuler(this.e.set(0, turn, 0)), this.s.set(w, h, d));
    this.keep(color, fade);
  }
  /** A beam from one place to another. */
  beam(x: number, y: number, z: number, x2: number, y2: number, z2: number, thick: number, color: string, fade = 1): void {
    if (this.n >= this.most) return;
    this.b.set(x2 - x, y2 - y, z2 - z);
    const d = this.b.length() || 1e-6;
    this.q.setFromUnitVectors(this.up, this.b.divideScalar(d));
    this.m.compose(this.a.set((x + x2) / 2, (y + y2) / 2, (z + z2) / 2), this.q, this.s.set(thick, thick, d));
    this.keep(color, fade);
  }
  private keep(color: string, fade: number): void {
    this.mesh.setMatrixAt(this.n, this.m);
    let c = this.known.get(color);
    if (!c) this.known.set(color, (c = new THREE.Color(color)));
    this.fades?.setX(this.n, fade);
    this.mesh.setColorAt(this.n++, c);
  }
  end(): void {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
    if (this.fades) this.fades.needsUpdate = true;
  }
  /** `hides` is whether one still covers what is behind it, so that a heap of them is no denser than one. */
  veil(opacity: number, hides = opacity === 1): void {
    const m = this.mesh.material as THREE.Material, through = opacity < 1;
    m.opacity = opacity;
    m.depthWrite = hides;
    // Three.js has to be told, or it goes on drawing them solid.
    if (m.transparent !== through) { m.transparent = through; m.needsUpdate = true; }
  }
  set opacity(v: number) { this.veil(v); }
  dispose(): void { this.stage.scene.remove(this.mesh); this.mesh.dispose(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
