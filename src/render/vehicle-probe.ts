import * as THREE from 'three';

export const DETAIL = 'detail';

export const PROBE = {
  layer: 6,
  size: 64,
  near: 0.16,
  far: 1500,
  height: 0.86,
  refreshTravel: 19,
} as const;

export class VehicleProbe {
  private readonly target = new THREE.WebGLCubeRenderTarget(PROBE.size, {
    type: THREE.HalfFloatType,
    generateMipmaps: false,
    minFilter: THREE.LinearFilter,
  });
  private readonly camera = new THREE.CubeCamera(PROBE.near, PROBE.far, this.target);
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private face = 0;
  private nextCapture = Number.NEGATIVE_INFINITY;
  private interval = 0;
  private ready = false;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    venue: THREE.Group,
    dome: THREE.Mesh,
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera.layers.set(PROBE.layer);
    this.camera.coordinateSystem = renderer.coordinateSystem;
    this.camera.updateCoordinateSystem();
    dome.layers.enable(PROBE.layer);
    const include = (object: THREE.Object3D): void => {
      if (object instanceof THREE.Light) object.layers.enable(PROBE.layer);
      if (!(object instanceof THREE.Mesh) || object.userData[DETAIL]) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      if (object.name === 'Skyline facades' || materials.every((material) => material instanceof THREE.MeshStandardMaterial)) {
        object.layers.enable(PROBE.layer);
      }
    };
    venue.traverse(include);
    scene.traverse((object) => { if (object instanceof THREE.Light) object.layers.enable(PROBE.layer); });
  }

  setInterval(seconds: number): void {
    if (seconds === this.interval) return;
    this.interval = seconds;
    this.invalidate();
  }

  invalidate(): void {
    this.face = 0;
    this.nextCapture = Number.NEGATIVE_INFINITY;
    this.ready = false;
  }

  update(x: number, z: number, seconds: number, mirror: THREE.IUniform<number>): THREE.Texture | null {
    if (this.interval <= 0) return null;
    if (this.face === 0) {
      const travelled = Math.hypot(x - this.camera.position.x, z - this.camera.position.z);
      if (this.ready && seconds < this.nextCapture && travelled < PROBE.refreshTravel) return this.target.texture;
      this.camera.position.set(x, PROBE.height, z);
      this.camera.updateMatrixWorld(true);
    }
    do this.capture(seconds, mirror); while (!this.ready);
    return this.target.texture;
  }

  private capture(seconds: number, mirror: THREE.IUniform<number>): void {
    const { face } = this, camera = this.camera.children[face];
    this.face = (face + 1) % this.camera.children.length;
    if (this.face === 0) {
      this.target.texture.needsPMREMUpdate = true;
      this.nextCapture = seconds + this.interval;
      this.ready = true;
    }
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const { renderer } = this;
    const previous = renderer.getRenderTarget();
    const previousFace = renderer.getActiveCubeFace();
    const previousMip = renderer.getActiveMipmapLevel();
    const shadowUpdate = renderer.shadowMap.needsUpdate;
    const mirrorStrength = mirror.value;
    try {
      renderer.shadowMap.needsUpdate = false;
      mirror.value = 0;
      renderer.setRenderTarget(this.target, face);
      renderer.clear();
      renderer.render(this.scene, camera);
    } finally {
      mirror.value = mirrorStrength;
      renderer.shadowMap.needsUpdate = shadowUpdate;
      renderer.setRenderTarget(previous, previousFace, previousMip);
    }
  }

  dispose(): void {
    this.target.dispose();
  }
}
