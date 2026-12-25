import * as THREE from 'three';

export const CLOSE_SHADOW = {
  views: 4,
  strip: 0.125,
  reach: [3.1, 2.5],
  middle: 0.55,
  edge: 0.48,
  bias: 0.2,
  soft: 1.5,
} as const;

export const WIDE_SHARE = 1 - CLOSE_SHADOW.strip;
export const CLOSE_VIEW = 'uCloseView';

const FLOATS = 4;
const LIT = ['standard', 'physical', 'lambert', 'phong', 'toon', 'shadow'] as const;
const views = new Float32Array(CLOSE_SHADOW.views * FLOATS);
const place = new THREE.Vector3(), shift = new THREE.Matrix4(), tile = new THREE.Vector4();

export const closeView = (view: number): Float32Array => views.subarray(view * FLOATS, (view + 1) * FLOATS);

export function lendCloseViews(): void {
  const every: Record<string, THREE.IUniform>[] = [THREE.UniformsLib.lights];
  for (const name of LIT) every.push(THREE.ShaderLib[name]?.uniforms ?? {});
  for (const uniforms of every) uniforms[CLOSE_VIEW] = { value: views };
}

export function lookClose(car: THREE.Matrix4, sun: THREE.OrthographicCamera, view: number, into: THREE.Matrix4): THREE.Matrix4 {
  const { reach: [across, along], middle } = CLOSE_SHADOW, nearer = sun.right / across, taller = sun.top / along, at = view * FLOATS;
  const { x, y } = place.set(0, middle, 0).applyMatrix4(car).applyMatrix4(sun.matrixWorldInverse);
  views[at] = x / sun.right / 2 + 0.5;
  views[at + 1] = y / sun.top / 2 + 0.5;
  views[at + 2] = nearer;
  views[at + 3] = taller;
  return into.makeScale(nearer, taller, 1).multiply(sun.matrixWorldInverse).premultiply(shift.makeTranslation(-x * nearer, -y * taller, 0));
}

export function castClose(mesh: THREE.Mesh, car: THREE.Object3D, view: number): void {
  mesh.onBeforeShadow = (renderer, _scene, _camera, sun) => {
    const side = renderer.getRenderTarget()?.width;
    if (!side || !(sun instanceof THREE.OrthographicCamera)) return;
    const wide = side / CLOSE_SHADOW.views;
    mesh.modelViewMatrix.multiplyMatrices(lookClose(car.matrixWorld, sun, view, mesh.modelViewMatrix), mesh.matrixWorld);
    renderer.state.viewport(tile.set(view * wide, side * WIDE_SHARE, wide, side * CLOSE_SHADOW.strip));
  };
  mesh.onAfterShadow = (renderer) => {
    const side = renderer.getRenderTarget()?.width;
    if (side) renderer.state.viewport(tile.set(0, 0, side, side * WIDE_SHARE));
  };
}
