import * as THREE from 'three';
import type { Atlas, Spot } from './atlas';
import type { Stage } from './stage';

export interface Card {
  x: number; y: number; z: number;
  /** Width and height. */
  w: number; h: number;
  spot: Spot;
  /** Left and right swapped. */
  flip?: boolean;
  /** Turned around the upright axis, for a card that stands. 0 faces the camera of a raised view. */
  turn?: number;
  /** Tipped over to the side, for a card that stands. */
  tip?: number;
  /** 0 is not there, 1 is solid. */
  fade?: number;
  /** Mixes a colour into it: how much, 0 to 1, of white. */
  flash?: number;
}

/**
 * A crowd of flat pictures from one atlas, drawn at once. `stand` ones are upright and as wide as
 * they are turned: people, flags. `lie` ones lie on the ground: rings, shadows. `face` ones always
 * look into the camera: marks. For every picture call `begin`, `put` for each, `end`.
 */
export class Cards {
  private mesh: THREE.InstancedMesh;
  private spots: THREE.InstancedBufferAttribute;
  private looks: THREE.InstancedBufferAttribute;
  /** Those of this picture, `n` of them. They are kept for the next one and written over. */
  private list: Card[] = [];
  private n = 0;
  private far: Float64Array;
  /** In which order they are drawn. */
  private order: number[] = [];
  private later = (a: number, b: number): number => (this.far[a] < this.far[b] ? 1 : this.far[a] > this.far[b] ? -1 : 0);
  private ahead = new THREE.Vector3();
  private m = new THREE.Matrix4();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();

  /** `through` shows them in front of everything. `lit` ones take the light of the world, and those that stand take `above` of it from the sky, 0 to 1. The haze does not reach those that are not `hazy`. Those that do not `hide` anything are for whatever one looks through: marks and other cards behind them still show. */
  constructor(private stage: Stage, atlas: Atlas, private most: number, private how: 'stand' | 'lie' | 'face', lit = false, through = false, above = 0.6, { hazy = true, hide = true } = {}) {
    this.far = new Float64Array(most);
    const g = new THREE.PlaneGeometry(1, 1);
    if (how === 'stand') g.translate(0, 0.5, 0);
    if (how === 'lie') g.rotateX(-Math.PI / 2);
    // The more of its light comes from above, the more alike it looks from every side.
    if (how === 'stand') { const n = [0, above, Math.sqrt(1 - above * above)]; (g.attributes.normal as THREE.BufferAttribute).array.set([...n, ...n, ...n, ...n]); }
    this.spots = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.looks = new THREE.InstancedBufferAttribute(new Float32Array(most * 2), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('spot', this.spots);
    g.setAttribute('look', this.looks);
    // A card is flat, so nothing of it lies behind itself. Otherwise three.js draws all of them twice and sets the material up anew each time.
    const o = { map: atlas.map, transparent: true, side: THREE.DoubleSide, forceSinglePass: true, depthTest: !through, depthWrite: how === 'stand' && !through && hide, fog: hazy };
    const mat = stage.painter.cards(o, lit, how === 'stand');
    this.mesh = new THREE.InstancedMesh(g, mat, most);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    // Crowds of one sort are drawn in the order in which they were made, wherever they stand.
    this.mesh.boundingSphere = new THREE.Sphere();
    this.mesh.renderOrder = through ? 9 : how === 'lie' ? 1 : how === 'face' ? 2.5 : hide ? 2 : 2.7;
    stage.scene.add(this.mesh);
  }
  begin(): void { this.n = 0; }
  /** What is in `c` is copied, so a game may use one card for all of them. More than there is room for are left out. */
  put(c: Card): void {
    if (this.n >= this.most) return;
    const o = (this.list[this.n++] ??= { x: 0.5, y: 0.5, z: 0.5, w: 0.5, h: 0.5, spot: c.spot, flip: false, turn: 0.5, tip: 0.5, fade: 0.5, flash: 0.5 });
    o.x = c.x; o.y = c.y; o.z = c.z; o.w = c.w; o.h = c.h; o.spot = c.spot;
    o.flip = c.flip ?? false; o.turn = c.turn ?? 0; o.tip = c.tip ?? 0; o.fade = c.fade ?? 1; o.flash = c.flash ?? 0;
  }
  end(): void {
    const { list, order, far, n, mesh, m, p, q, s, e } = this, cam = this.stage.camera;
    mesh.count = n;
    mesh.visible = n > 0;
    if (!n) return;
    order.length = n;
    for (let i = 0; i < n; i++) order[i] = i;
    // Those one can see through must come after what is behind them.
    if (this.how !== 'lie') {
      const f = cam.getWorldDirection(this.ahead);
      for (let i = 0; i < n; i++) { const c = list[i]; far[i] = c.x * f.x + c.y * f.y + c.z * f.z; }
      order.sort(this.later);
    }
    for (let i = 0; i < n; i++) {
      const c = list[order[i]];
      if (this.how === 'face') q.copy(cam.quaternion); else q.setFromEuler(e.set(0, c.turn!, this.how === 'stand' ? c.tip! : 0, 'YXZ'));
      mesh.setMatrixAt(i, m.compose(p.set(c.x, c.y, c.z), q, this.how === 'lie' ? s.set(c.w, 1, c.h) : s.set(c.w, c.h, 1)));
      const { l, t, r, b } = c.spot;
      this.spots.setXYZW(i, c.flip ? r : l, t, c.flip ? l : r, b);
      this.looks.setXY(i, c.fade!, c.flash!);
    }
    mesh.instanceMatrix.needsUpdate = this.spots.needsUpdate = this.looks.needsUpdate = true;
  }
  dispose(): void { this.stage.scene.remove(this.mesh); this.mesh.dispose(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
