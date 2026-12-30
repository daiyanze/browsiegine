import * as THREE from 'three';
import type { Stage } from './stage';

export interface SeaLook {
  /** The water where one looks down into it, and where the waves are thin. */
  deep: string; shallow: string;
  /** What the water mirrors, and the sky above and at the horizon. The water fades into the last one. */
  mirror: string; high: string; low: string;
  /** Where the sun stands. */
  sun: [x: number, y: number, z: number];
  /** From where on the water fades, and where it is gone. */
  haze: [near: number, far: number];
  /** How rough it is. 1 is a fresh breeze. */
  rough?: number;
}

/**
 * Water to the horizon with the sky above it. It lies at the height 0 and follows the camera, so it has no rim.
 * The waves are only light and shade: whatever swims has to be rocked by the game. Give `Stage.reach` a far end that is wide enough.
 * It draws with WebGL only.
 */
export class Sea {
  private water: THREE.Mesh;
  private sky: THREE.Mesh;
  private time = { value: 0 };
  private still = { value: 0 };

  constructor(private stage: Stage, look: SeaLook) {
    if (stage.api !== 'webgl') throw new Error('Sea needs a stage that draws with WebGL');
    // Colours as they are on the screen: these shaders mix them themselves.
    const c = (s: string): THREE.Color => new THREE.Color(s).convertLinearToSRGB(), sun = new THREE.Vector3(...look.sun).normalize(), far = look.haze[1] * 1.02;
    const u = { time: this.time, still: this.still, sun: { value: sun }, deep: { value: c(look.deep) }, shallow: { value: c(look.shallow) }, mirror: { value: c(look.mirror) }, high: { value: c(look.high) }, low: { value: c(look.low) }, haze: { value: new THREE.Vector2(...look.haze) }, rough: { value: look.rough ?? 1 } };
    // Its middle is a little aside: a corner straight below a level eye has no depth, and then nothing of the water is drawn.
    // Ring by ring, small ones near by: in a triangle of thousands of units graphics cards place a wave a little differently in every picture.
    const rings = new THREE.RingGeometry(0, far, 48, 12), at = rings.attributes.position;
    for (let i = 0; i < at.count; i++) { const x = at.getX(i), y = at.getY(i), k = (Math.hypot(x, y) / far) ** 2; at.setXY(i, x * k, y * k); }
    rings.rotateX(-Math.PI / 2).translate(0.37, 0, 0.59);
    this.water = new THREE.Mesh(rings, new THREE.ShaderMaterial({
      uniforms: u, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 8,
      vertexShader: 'varying vec3 w; void main() { vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `varying vec3 w; uniform vec3 sun, deep, shallow, mirror, low; uniform vec2 haze; uniform float time, rough, still;
        float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 17.0); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        float wave(vec2 p, float d) {
          float a = 0.0, k = 0.55; mat2 m = mat2(0.8, 0.6, -0.6, 0.8); p *= 0.16;
          // Far away the small waves are finer than a pixel and would only flicker.
          for (int i = 0; i < 5; i++) { float s = 1.0 - smoothstep(0.5, 1.0, d * 0.0011 * float(i + 1)); a += k * mix(0.5, 1.0 - abs(2.0 * noise(p + time * (0.10 + 0.05 * float(i)) * (1.0 - 0.5 * still)) - 1.0), s * (i > 2 ? 1.0 - still : 1.0)); p = m * p * 1.95 + 3.7; k *= 0.5; }
          return a;
        }
        void main() {
          vec3 v = cameraPosition - w; float d = length(v); v /= d;
          // Through a spyglass a far place is near: what counts is how much of the water one pixel shows.
          float e = max(mix(0.15, 0.7, still), length(fwidth(w.xz)) * 0.7), far = e * 220.0;
          float a = wave(w.xz, far), x = wave(w.xz + vec2(e, 0.0), far), z = wave(w.xz + vec2(0.0, e), far), h = 1.25 * rough / (1.0 + far * 0.012);
          vec3 n = normalize(vec3((a - x) / e * h, 1.0, (a - z) / e * h));
          float f = pow(1.0 - max(dot(n, v), 0.0), 4.0);
          // From afar a glint is finer than a pixel and would come and go: there it is wide and weak.
          float dim = smoothstep(25.0, 70.0, far);
          vec3 c = mix(mix(deep, shallow, smoothstep(0.45, 1.05, a)), mirror, clamp(f * 0.75 + 0.05, 0.0, 1.0));
          c += vec3(1.0, 0.93, 0.78) * pow(max(dot(n, normalize(v + sun)), 0.0), mix(220.0, 60.0, dim)) * mix(0.8, 0.22, dim) * (1.0 - still) + smoothstep(0.98, 1.1, a) * (1.0 - still) * 0.3 / (1.0 + far * 0.01);
          gl_FragColor = vec4(mix(c, low, smoothstep(haze.x, haze.y, d)), 1.0);
        }`,
    }));
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(far, 32, 16), new THREE.ShaderMaterial({
      uniforms: u, side: THREE.BackSide, depthWrite: false, depthTest: false,
      vertexShader: 'varying vec3 p; void main() { p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 p; uniform vec3 sun, high, low; uniform float time;
        float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 17.0); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          vec3 q = normalize(p); float h = clamp(q.y, 0.0, 1.0); vec3 c = mix(low, high, pow(h, 0.55));
          // Clouds on a flat ceiling, thinner towards the horizon.
          vec2 g = q.xz / (q.y + 0.12) * 1.7 + time * 0.004; float k = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { k += a * noise(g); g = g * 2.1 + 5.3; a *= 0.5; }
          c = mix(c, vec3(1.0), smoothstep(0.5, 0.72, k) * smoothstep(0.02, 0.16, q.y) * 0.85);
          float s = max(dot(q, sun), 0.0); c += vec3(1.0, 0.85, 0.6) * (pow(s, 500.0) + pow(s, 14.0) * 0.14);
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = this.water.frustumCulled = false;
    stage.scene.add(this.sky, this.water);
  }
  /**
   * How calm the water is, 0 to 1. For a camera high above that travels fast: then it has only its large, slow waves,
   * and no glints or crests that would come and go as it passes over them.
   */
  calm(much: number): void { this.still.value = much; }
  /** Call for every picture, after the camera has been placed, with the seconds since the last one. */
  flow(dt: number): void {
    this.time.value = (this.time.value + dt) % 3600;
    const { x, y, z } = this.stage.camera.position;
    this.sky.position.set(x, y, z);
    // In whole steps: the waves belong to the place and not to the plane.
    this.water.position.set(Math.round(x), 0, Math.round(z));
  }
  dispose(): void { for (const m of [this.water, this.sky]) { this.stage.scene.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }
}
