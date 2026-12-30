import * as THREE from 'three';
import { DirectRenderPipeline, MeshBasicNodeMaterial, MeshLambertNodeMaterial, WebGPURenderer } from 'three/webgpu';
import { Fn, attribute, float, materialOpacity, mix, texture, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Look, Painter } from './painter';
import { Stage } from './stage';

class WebGPUPainter implements Painter {
  readonly api = 'webgpu';
  /** Mixes what one can see through as WebGL does, and saves a pass over the whole picture. */
  private direct: DirectRenderPipeline;
  private sky = new THREE.Color();

  constructor(private gl: WebGPURenderer, shadows: boolean) {
    gl.info.autoReset = false;
    gl.shadowMap.enabled = shadows;
    this.direct = new DirectRenderPipeline(gl);
  }
  size(w: number, h: number, ratio: number): void { this.gl.setPixelRatio(ratio); this.gl.setSize(w, h, false); }
  shadowsChanged(sun: THREE.DirectionalLight): void { sun.shadow.autoUpdate = false; sun.shadow.needsUpdate = true; }
  render(scene: THREE.Scene, camera: THREE.Camera, over: [THREE.Scene, THREE.Camera] | null): void {
    const { gl, direct } = this, sky = scene.background as THREE.Color | null;
    gl.info.reset();
    // Three.js would draw a plain sky as a ball around everything. The canvas is simply filled with it instead, which takes the colour as the screen shows it.
    if (sky) this.sky.copy(sky).convertLinearToSRGB(); else this.sky.set(0);
    gl.setClearColor(this.sky, 1);
    scene.background = null;
    direct.render(scene, camera);
    scene.background = sky;
    if (!over) return;
    gl.autoClearColor = false;
    direct.render(...over);
    gl.autoClearColor = true;
  }
  cost(): { calls: number; triangles: number } { const { drawCalls: calls, triangles } = this.gl.info.render; return { calls, triangles }; }
  ready(map: THREE.Texture): void { this.gl.initTexture(map); }

  cards(o: Look & { map: THREE.Texture }, lit: boolean, cut: boolean): THREE.Material {
    const mat = lit ? new MeshLambertNodeMaterial(o) : new MeshBasicNodeMaterial(o);
    const spot = attribute<'vec4'>('spot', 'vec4'), look = varying(attribute<'vec2'>('look', 'vec2'));
    const at = varying(vec2(mix(spot.x, spot.z, uv().x), float(1).sub(mix(spot.w, spot.y, uv().y))));
    mat.colorNode = Fn(() => {
      const texel = texture(o.map, at).toVar();
      if (cut) texel.a.lessThan(0.5).discard();
      return vec4(mix(texel.rgb, vec3(1), look.y), (cut ? float(1) : texel.a).mul(look.x));
    })();
    return mat;
  }
  fading(o: Look, lit: boolean): THREE.Material {
    const mat = lit ? new MeshLambertNodeMaterial(o) : new MeshBasicNodeMaterial(o);
    mat.opacityNode = materialOpacity.mul(varying(attribute<'float'>('fade', 'float')));
    return mat;
  }
}

/**
 * Makes a `Stage` that draws with WebGPU instead of WebGL. Everything else about it is the same, and
 * so is what one puts on it. It takes a moment, so wait for it.
 *
 * Where there is no WebGPU it throws and leaves the canvas alone: catch it, and `new Stage` with the
 * same canvas draws with WebGL. A canvas that has been drawn on with one can not change to the other.
 */
export async function openWebGPU(canvas: HTMLCanvasElement, slant?: [up: number, back: number], shadows = 4096): Promise<Stage> {
  // Asked for here, because three.js would quietly take WebGL by itself where it gets none.
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('there is no WebGPU');
  const device = await adapter.requestDevice({ requiredFeatures: [...adapter.features] as GPUFeatureName[] });
  const gl = new WebGPURenderer({ canvas, device, antialias: true, alpha: false });
  await gl.init();
  return new Stage(canvas, slant, shadows, new WebGPUPainter(gl, shadows > 0));
}
