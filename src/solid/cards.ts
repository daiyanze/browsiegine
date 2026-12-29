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
  private list: (Card & { far: number })[] = [];
  private m = new THREE.Matrix4();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();

  /** `through` shows them in front of everything. `lit` ones take the light of the world, and those that stand take `above` of it from the sky, 0 to 1. The haze does not reach those that are not `hazy`. Those that do not `hide` anything are for whatever one looks through: marks and other cards behind them still show. */
  constructor(private stage: Stage, atlas: Atlas, private most: number, private how: 'stand' | 'lie' | 'face', lit = false, through = false, above = 0.6, { hazy = true, hide = true } = {}) {
    const g = new THREE.PlaneGeometry(1, 1);
    if (how === 'stand') g.translate(0, 0.5, 0);
    if (how === 'lie') g.rotateX(-Math.PI / 2);
    // The more of its light comes from above, the more alike it looks from every side.
    if (how === 'stand') { const n = [0, above, Math.sqrt(1 - above * above)]; (g.attributes.normal as THREE.BufferAttribute).array.set([...n, ...n, ...n, ...n]); }
    this.spots = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.looks = new THREE.InstancedBufferAttribute(new Float32Array(most * 2), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('spot', this.spots);
    g.setAttribute('look', this.looks);
    const o = { map: atlas.map, transparent: true, side: THREE.DoubleSide, depthTest: !through, depthWrite: how === 'stand' && !through && hide, fog: hazy };
    const mat = lit ? new THREE.MeshLambertMaterial(o) : new THREE.MeshBasicMaterial(o);
    const cut = how === 'stand' ? 'if (texel.a < 0.5) discard; texel.a = 1.0;' : '';
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 spot; attribute vec2 look; varying vec2 vSpot; varying vec2 vLook;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvSpot = vec2(mix(spot.x, spot.z, uv.x), 1.0 - mix(spot.w, spot.y, uv.y)); vLook = look;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSpot; varying vec2 vLook;')
        .replace('#include <map_fragment>', `vec4 texel = texture2D(map, vSpot); ${cut} texel.rgb = mix(texel.rgb, vec3(1.0), vLook.y); diffuseColor *= texel; diffuseColor.a *= vLook.x;`);
    };
    mat.customProgramCacheKey = () => `cards ${how}`;
    this.mesh = new THREE.InstancedMesh(g, mat, most);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    // Crowds of one sort are drawn in the order in which they were made, wherever they stand.
    this.mesh.boundingSphere = new THREE.Sphere();
    this.mesh.renderOrder = through ? 9 : how === 'lie' ? 1 : how === 'face' ? 2.5 : hide ? 2 : 2.7;
    stage.scene.add(this.mesh);
  }
  begin(): void { this.list.length = 0; }
  put(c: Card): void { if (this.list.length < this.most) this.list.push(Object.assign(c, { far: 0 })); }
  end(): void {
    const { list, mesh, m, p, q, s, e } = this, cam = this.stage.camera;
    mesh.count = list.length;
    mesh.visible = list.length > 0;
    if (!list.length) return;
    // Those one can see through must come after what is behind them.
    if (this.how !== 'lie') {
      const f = cam.getWorldDirection(new THREE.Vector3());
      for (const c of list) c.far = c.x * f.x + c.y * f.y + c.z * f.z;
      list.sort((a, b) => b.far - a.far);
    }
    list.forEach((c, i) => {
      if (this.how === 'face') q.copy(cam.quaternion); else q.setFromEuler(e.set(0, c.turn ?? 0, this.how === 'stand' ? c.tip ?? 0 : 0, 'YXZ'));
      mesh.setMatrixAt(i, m.compose(p.set(c.x, c.y, c.z), q, this.how === 'lie' ? s.set(c.w, 1, c.h) : s.set(c.w, c.h, 1)));
      const { l, t, r, b } = c.spot;
      this.spots.setXYZW(i, c.flip ? r : l, t, c.flip ? l : r, b);
      this.looks.setXY(i, c.fade ?? 1, c.flash ?? 0);
    });
    mesh.instanceMatrix.needsUpdate = this.spots.needsUpdate = this.looks.needsUpdate = true;
  }
  dispose(): void { this.stage.scene.remove(this.mesh); this.mesh.dispose(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
