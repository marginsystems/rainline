import * as THREE from 'three';
import { shrinkPoints } from './point-size.ts';

export const REFLECTED_LAYER = 0;
export const UNREFLECTED_LAYER = 1;
export const WATER_LAYER = 2;
export const MIRROR_LAYER = 5;
export const REFLECTION_MSAA_SAMPLES = 4;
export const COLOR_ONLY_RESOLVE: Pick<THREE.RenderTargetOptions, 'resolveDepthBuffer' | 'resolveStencilBuffer' | 'storeMultisampledDepthBuffer' | 'storeMultisampledStencilBuffer'> = {
  resolveDepthBuffer: false,
  resolveStencilBuffer: false,
  storeMultisampledDepthBuffer: false,
  storeMultisampledStencilBuffer: false,
};

export class PlanarReflection {
  readonly target: THREE.WebGLRenderTarget;
  readonly textureMatrix = new THREE.Matrix4();
  readonly strength: THREE.IUniform<number> = { value: 1 };
  readonly level: THREE.IUniform<number> = { value: 0 };
  height = 0;
  enabled = true;
  private readonly clipped: boolean;
  private drawn = 1;
  private readonly clip = new THREE.Vector4();
  private readonly corner = new THREE.Vector4();
  private readonly plane = new THREE.Plane();
  private readonly mirrored = new THREE.PerspectiveCamera();
  private readonly eye = new THREE.Vector3();
  private readonly rotation = new THREE.Matrix4();
  private readonly ahead = new THREE.Vector3();

  constructor(samples = REFLECTION_MSAA_SAMPLES, layers: readonly number[] = [REFLECTED_LAYER], clipped = false) {
    this.clipped = clipped;
    this.target = new THREE.WebGLRenderTarget(2, 2, { ...COLOR_ONLY_RESOLVE, type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, samples });
    this.mirrored.layers.disableAll();
    for (const layer of layers) this.mirrored.layers.enable(layer);
  }

  setSize(width: number, height: number, drawn = this.drawn): void {
    this.drawn = drawn;
    this.level.value = Math.log2(drawn);
    this.target.setSize(Math.max(2, Math.floor(width * this.drawn)), Math.max(2, Math.floor(height * this.drawn)));
  }

  smear(probes: number): void {
    const { texture } = this.target;
    if (texture.anisotropy === probes) return;
    texture.anisotropy = probes;
    this.target.dispose();
  }

  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    if (!this.enabled || this.eye.y <= this.height) return;
    this.rotation.extractRotation(camera.matrixWorld);
    this.ahead.set(0, 0, -1).applyMatrix4(this.rotation).add(this.eye);
    const mirrored = this.mirrored;
    mirrored.position.set(this.eye.x, 2 * this.height - this.eye.y, this.eye.z);
    mirrored.up.set(0, 1, 0).applyMatrix4(this.rotation);
    mirrored.up.y *= -1;
    mirrored.lookAt(this.ahead.x, 2 * this.height - this.ahead.y, this.ahead.z);
    mirrored.near = camera.near;
    mirrored.far = camera.far;
    mirrored.updateMatrixWorld();
    mirrored.projectionMatrix.copy(camera.projectionMatrix);
    mirrored.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    this.textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(mirrored.projectionMatrix).multiply(mirrored.matrixWorldInverse);
    if (this.clipped) this.clipBelow(mirrored);
    const previous = renderer.getRenderTarget(), { strength } = this, whole = strength.value;
    renderer.setRenderTarget(this.target);
    strength.value = 0;
    try {
      inspectFramebuffer(renderer, this.target, 'mirror');
      renderer.clear();
      shrinkPoints(this.drawn, () => { renderer.render(scene, mirrored); });
    } finally {
      strength.value = whole;
      renderer.setRenderTarget(previous);
    }
  }

  private clipBelow(mirrored: THREE.PerspectiveCamera): void {
    this.plane.set(UP, -this.height).applyMatrix4(mirrored.matrixWorldInverse);
    const { clip, corner, plane } = this, projection = mirrored.projectionMatrix, e = projection.elements;
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    corner.set((Math.sign(clip.x) + (e[8] ?? 0)) / (e[0] ?? 1), (Math.sign(clip.y) + (e[9] ?? 0)) / (e[5] ?? 1), -1, (1 + (e[10] ?? 0)) / (e[14] ?? 1));
    clip.multiplyScalar(2 / clip.dot(corner));
    e[2] = clip.x;
    e[6] = clip.y;
    e[10] = clip.z + 1;
    e[14] = clip.w;
    mirrored.projectionMatrixInverse.copy(projection).invert();
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const reportedTargets = new WeakMap<THREE.WebGLRenderTarget, string>();

export function inspectFramebuffer(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, label: string): void {
  const prior = reportedTargets.get(target);
  if (prior === 'off') return;
  if (!prior && (typeof window === 'undefined' || new URLSearchParams(window.location.search).get('diagnostics') !== '1')) {
    reportedTargets.set(target, 'off');
    return;
  }
  const dimensions = `${target.width}x${target.height} requested=${target.samples}`;
  if (prior === dimensions) return;
  const gl = renderer.getContext();
  const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  console.info(`Rainline ${label} ${dimensions} samples=${gl.getParameter(gl.SAMPLES)} complete=${complete}`);
  reportedTargets.set(target, dimensions);
}
