import * as THREE from 'three';
import { COLOR_ONLY_RESOLVE, inspectFramebuffer, REFLECTED_LAYER, UNREFLECTED_LAYER, WATER_LAYER } from './reflection.ts';

export const REAR_VIEW = {
  aspect: 5,
  halfWidth: 1.19,
  place: [0, 1.22, -2.1],
  aim: [0, 0.98, -12],
  near: 0.4,
  far: 1600,
  middle: { centre: 0.5, span: 0.4 },
  side: { centre: 0.27, span: 0.17 },
  gap: 0.3,
} as const;

export class RearView {
  readonly target = new THREE.WebGLRenderTarget(2, 2, { ...COLOR_ONLY_RESOLVE, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  private readonly camera = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(Math.atan(REAR_VIEW.halfWidth / REAR_VIEW.aspect) * 2), REAR_VIEW.aspect, REAR_VIEW.near, REAR_VIEW.far);
  private readonly aim = new THREE.Vector3();
  private car: THREE.Object3D | null = null;

  constructor() {
    this.camera.layers.disableAll();
    for (const layer of [REFLECTED_LAYER, UNREFLECTED_LAYER, WATER_LAYER]) this.camera.layers.enable(layer);
  }

  setWidth(width: number): void {
    this.target.setSize(Math.round(width), Math.round(width / REAR_VIEW.aspect));
  }

  follow(car: THREE.Object3D | null): void {
    this.car = car;
  }

  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
    const { car, camera } = this;
    if (!car) return;
    camera.position.set(...REAR_VIEW.place).applyMatrix4(car.matrixWorld);
    camera.up.set(0, 1, 0).transformDirection(car.matrixWorld);
    camera.lookAt(this.aim.set(...REAR_VIEW.aim).applyMatrix4(car.matrixWorld));
    camera.updateMatrixWorld();
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    try {
      inspectFramebuffer(renderer, this.target, 'rear view');
      renderer.clear();
      renderer.render(scene, camera);
    } finally {
      renderer.setRenderTarget(previous);
    }
  }
}

interface Pane {
  left: number;
  right: number;
  low: number;
  high: number;
}

export function mirrorPanes(positions: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Pane[] {
  const order = Array.from({ length: positions.count }, (_, i) => i).sort((a, b) => positions.getX(a) - positions.getX(b)), panes: Pane[] = [];
  for (const i of order) {
    const x = positions.getX(i), y = positions.getY(i), last = panes.at(-1);
    if (last && x - last.right < REAR_VIEW.gap) {
      last.right = x;
      last.low = Math.min(last.low, y);
      last.high = Math.max(last.high, y);
    } else panes.push({ left: x, right: x, low: y, high: y });
  }
  return panes;
}

export function mirrorCoordinates(positions: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): THREE.Float32BufferAttribute {
  const panes = mirrorPanes(positions), coordinates = new THREE.Float32BufferAttribute(positions.count * 2, 2), middle = (panes.length - 1) / 2;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), index = panes.findIndex((pane) => x >= pane.left - 1e-6 && x <= pane.right + 1e-6), pane = panes[index];
    if (!pane) continue;
    const view = index === middle ? REAR_VIEW.middle : REAR_VIEW.side, away = Math.sign(index - middle) * (0.5 - view.centre);
    const wide = Math.max(pane.right - pane.left, 1e-6), tall = pane.high - pane.low, across = (x - pane.left) / wide - 0.5, up = (positions.getY(i) - pane.low) / Math.max(tall, 1e-6) - 0.5;
    coordinates.setXY(i, 0.5 - away - across * view.span, 0.5 + up * view.span * REAR_VIEW.aspect * tall / wide);
  }
  return coordinates;
}
