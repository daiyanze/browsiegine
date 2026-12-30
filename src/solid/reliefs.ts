import * as THREE from 'three';
import type { Stage } from './stage';

/** Each pixel of a small picture grown into a block. The picture points along x, its middle is the origin. */
function grow(pic: HTMLCanvasElement, inked: boolean): THREE.BufferGeometry {
  const { width: w, height: h } = pic, px = pic.getContext('2d')!.getImageData(0, 0, w, h).data, color = new THREE.Color();
  // The dark rim is thinner than what it surrounds.
  const depth = (x: number, y: number): number => {
    const o = (y * w + x) * 4;
    if (x < 0 || y < 0 || x >= w || y >= h || px[o + 3] < 128) return 0;
    return px[o] + px[o + 1] + px[o + 2] < 100 ? (inked ? 1.3 : 0) : 2.2;
  };
  const pos: number[] = [], col: number[] = [], nor: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[], n: number[]): void => { for (const v of [a, b, c, a, c, d]) { pos.push(...v); nor.push(...n); col.push(color.r, color.g, color.b); } };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const t = depth(x, y);
    if (!t) continue;
    const o = (y * w + x) * 4, l = x - w / 2, r = l + 1, u = h / 2 - y, b = u - 1;
    color.setRGB(px[o] / 255, px[o + 1] / 255, px[o + 2] / 255, THREE.SRGBColorSpace);
    quad([l, b, t], [r, b, t], [r, u, t], [l, u, t], [0, 0, 1]);
    quad([r, b, -t], [l, b, -t], [l, u, -t], [r, u, -t], [0, 0, -1]);
    if (depth(x + 1, y) < t) quad([r, b, t], [r, b, -t], [r, u, -t], [r, u, t], [1, 0, 0]);
    if (depth(x - 1, y) < t) quad([l, b, -t], [l, b, t], [l, u, t], [l, u, -t], [-1, 0, 0]);
    if (depth(x, y - 1) < t) quad([l, u, t], [r, u, t], [r, u, -t], [l, u, -t], [0, 1, 0]);
    if (depth(x, y + 1) < t) quad([l, b, -t], [r, b, -t], [r, b, t], [l, b, t], [0, -1, 0]);
  }
  const g = new THREE.BufferGeometry();
  for (const [k, a] of [['position', pos], ['normal', nor], ['color', col]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3));
  return g;
}

/**
 * Pixel pictures with depth, such as weapons: in the hands of a crowd, on the ground, or one held
 * in front of the camera. All that show the same picture are drawn at once.
 */
export class Reliefs {
  private kinds = new Map<string, { mesh: THREE.InstancedMesh; n: number }>();
  private bare = new Map<string, THREE.BufferGeometry>();
  private mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  private m = new THREE.Matrix4();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  /** One of a crowd and nothing to see, so that `Stage.warm` can prepare for weapons nobody has shown yet. */
  private none: THREE.InstancedMesh;
  private hand: THREE.Mesh;
  private paws: THREE.Mesh[];
  private flash: THREE.Mesh;

  /** `pic` gives the picture for a name, `most` is how many of one kind are ever shown. */
  constructor(private stage: Stage, private pic: (name: string) => HTMLCanvasElement, private most: number) {
    const pads = new THREE.MeshLambertMaterial();
    const dot = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'color']) dot.setAttribute(k, new THREE.Float32BufferAttribute(new Float32Array(9), 3));
    this.none = new THREE.InstancedMesh(dot, this.mat, 1);
    this.none.visible = false;
    stage.scene.add(this.none);
    this.hand = new THREE.Mesh(dot, this.mat);
    this.paws = [0, 1].map(() => new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.3), pads));
    this.paws[0].position.set(0.03, -0.14, 0.2);
    this.paws[0].rotation.set(-0.5, 0.15, 0);
    this.paws[1].position.set(-0.07, -0.11, -0.04);
    this.paws[1].rotation.set(-0.5, -0.6, 0);
    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    this.flash.position.set(0, 0.03, -0.28);
    stage.held.add(this.hand, ...this.paws, this.flash);
  }
  begin(): void { for (const k of this.kinds.values()) k.n = 0; }
  /** `yaw` 0 points up the map and a quarter turn right, `pitch` up, `roll` around its own length. */
  put(name: string, x: number, y: number, z: number, size: number, yaw: number, pitch = 0, roll = 0): void {
    let k = this.kinds.get(name);
    if (!k) {
      const mesh = new THREE.InstancedMesh(grow(this.pic(name), true), this.mat, this.most);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      this.stage.scene.add(mesh);
      this.kinds.set(name, (k = { mesh, n: 0 }));
    }
    if (k.n >= this.most) return;
    k.mesh.setMatrixAt(k.n++, this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(roll, Math.PI / 2 - yaw, pitch, 'YXZ')), this.s.setScalar(size)));
  }
  end(): void { for (const { mesh, n } of this.kinds.values()) { mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = n > 0; } }

  /** What the player holds in front of the eyes, with paws in the given colour or none. Null puts it away. `rim` keeps the dark edge of the picture. */
  hold(name: string | null, paw: string | null = '#444', lift = 0, { size = 0.0165, rim = false } = {}): void {
    this.stage.held.visible = name !== null;
    if (name === null) return;
    const key = rim ? `${name} rim` : name;
    let g = this.bare.get(key);
    if (!g) this.bare.set(key, (g = grow(this.pic(name), rim)));
    this.hand.geometry = g;
    this.hand.scale.setScalar(size);
    this.hand.rotation.set(0, Math.PI / 2 + 0.09, lift);
    for (const p of this.paws) p.visible = paw !== null;
    if (paw) (this.paws[0].material as THREE.MeshLambertMaterial).color.set(paw);
  }
  /** Moves it: to the right, up and ahead, and turns it up, right and over. */
  sway(right: number, up: number, ahead: number, pitch = 0, yaw = 0, roll = 0): void {
    this.stage.held.position.set(right, up, -ahead);
    this.stage.held.rotation.set(pitch, yaw, roll);
  }
  /** A light at its muzzle, or none. */
  fire(color: string | null, turn = 0): void {
    this.flash.visible = color !== null;
    if (color) { (this.flash.material as THREE.MeshBasicMaterial).color.set(color); this.flash.rotation.z = turn; }
  }
  dispose(): void {
    const { scene, held } = this.stage;
    for (const { mesh } of this.kinds.values()) { scene.remove(mesh); mesh.dispose(); mesh.geometry.dispose(); }
    scene.remove(this.none);
    this.none.dispose();
    this.none.geometry.dispose();
    for (const g of this.bare.values()) g.dispose();
    held.remove(this.hand, ...this.paws, this.flash);
    held.visible = false;
    for (const m of [...this.paws, this.flash]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    this.mat.dispose();
  }
}
