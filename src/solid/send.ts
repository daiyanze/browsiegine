import type { InstancedBufferAttribute } from 'three';

/** Tells three.js to bring the first `n` of these to the graphics card with the next picture, and not all there is room for. */
export function send(a: InstancedBufferAttribute, n: number): void {
  a.clearUpdateRanges();
  a.addUpdateRange(0, n * a.itemSize);
  a.needsUpdate = true;
}
