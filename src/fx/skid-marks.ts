import * as THREE from 'three';

export const SKID = {
  segments: 3600,
  width: 0.26,
  height: 0.004,
  minStep: 0.25,
  maxStep: 4,
  opacity: 0.62,
  edge: 0.18,
  ribs: 4,
  ribDepth: 0.38,
  patchesPerMetre: 6,
  patchDepth: 0.42,
} as const;

const RUBBER = {
  vertex: `attribute float aAcross;
varying float vAcross;
varying vec2 vRoad;`,
  fragment: `varying float vAcross;
varying vec2 vRoad;
float rubberSpeck(vec2 cell) {
  vec3 p = fract(vec3(cell.xyx) * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float rubberPatch(vec2 at) {
  vec2 cell = floor(at), part = fract(at), soft = part * part * (3.0 - 2.0 * part);
  return mix(mix(rubberSpeck(cell), rubberSpeck(cell + vec2(1.0, 0.0)), soft.x), mix(rubberSpeck(cell + vec2(0.0, 1.0)), rubberSpeck(cell + 1.0), soft.x), soft.y);
}`,
  shade: `float ribs = mix(0.5 + 0.5 * cos(vAcross * ${(SKID.ribs * Math.PI * 2).toFixed(4)}), 0.5, smoothstep(0.1, 0.35, fwidth(vAcross) * ${SKID.ribs.toFixed(1)}));
diffuseColor.a *= smoothstep(0.0, ${SKID.edge}, vAcross) * (1.0 - smoothstep(${1 - SKID.edge}, 1.0, vAcross)) * (1.0 - ${SKID.ribDepth} * ribs) * (1.0 - ${SKID.patchDepth} * rubberPatch(vRoad * ${SKID.patchesPerMetre.toFixed(1)}));`,
} as const;

export const SKID_WHEELS = { player: 4, rivals: 12 } as const;

interface Trail {
  x: number;
  y: number;
  z: number;
  leftX: number;
  leftZ: number;
  rightX: number;
  rightZ: number;
  alpha: number;
  drawing: boolean;
  started: boolean;
}

export class SkidMarks {
  readonly object: THREE.Mesh;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly positions: THREE.BufferAttribute;
  private readonly colours: THREE.BufferAttribute;
  private readonly trails: Trail[] = [];
  private next = 0;

  constructor(wheels: number) {
    const geometry = new THREE.BufferGeometry();
    this.positions = new THREE.BufferAttribute(new Float32Array(SKID.segments * 4 * 3), 3);
    this.colours = new THREE.BufferAttribute(new Float32Array(SKID.segments * 4 * 4), 4);
    this.positions.setUsage(THREE.DynamicDrawUsage);
    this.colours.setUsage(THREE.DynamicDrawUsage);
    const indices: number[] = [];
    for (let i = 0; i < SKID.segments; i++) indices.push(i * 4, i * 4 + 2, i * 4 + 1, i * 4 + 1, i * 4 + 2, i * 4 + 3);
    geometry.setAttribute('position', this.positions);
    geometry.setAttribute('color', this.colours);
    geometry.setAttribute('aAcross', new THREE.BufferAttribute(Float32Array.from({ length: SKID.segments * 4 }, (_, corner) => corner % 2), 1));
    geometry.setIndex(indices);
    this.material = new THREE.MeshBasicMaterial({ color: 0x000000, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
    this.material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${RUBBER.vertex}`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvAcross = aAcross;\nvRoad = position.xz;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${RUBBER.fragment}`).replace('#include <color_fragment>', `#include <color_fragment>\n${RUBBER.shade}`);
    };
    this.object = new THREE.Mesh(geometry, this.material);
    this.object.frustumCulled = false;
    for (let i = 0; i < wheels; i++) this.trails.push({ x: 0, y: SKID.height, z: 0, leftX: 0, leftZ: 0, rightX: 0, rightZ: 0, alpha: 0, drawing: false, started: false });
  }

  dispose(): void {
    this.object.geometry.dispose();
    this.material.dispose();
  }

  clear(): void {
    (this.positions.array as Float32Array).fill(0);
    (this.colours.array as Float32Array).fill(0);
    this.positions.clearUpdateRanges();
    this.colours.clearUpdateRanges();
    this.positions.needsUpdate = true;
    this.colours.needsUpdate = true;
    this.next = 0;
    for (let i = 0; i < this.trails.length; i++) this.lift(i);
  }

  lift(wheel: number): void {
    const trail = this.trails[wheel];
    if (!trail) return;
    trail.drawing = false;
    trail.started = false;
  }

  mark(wheel: number, x: number, z: number, strength: number, road = 0): void {
    const trail = this.trails[wheel];
    if (!trail) return;
    const alpha = Math.min(1, strength) * SKID.opacity, y = road + SKID.height;
    if (!trail.drawing) {
      Object.assign(trail, { x, y, z, leftX: x, leftZ: z, rightX: x, rightZ: z, alpha: 0, drawing: true, started: false });
      return;
    }
    const dx = x - trail.x, dz = z - trail.z;
    const step = Math.hypot(dx, dz);
    if (step < SKID.minStep) return;
    if (step > SKID.maxStep) {
      Object.assign(trail, { x, y, z, leftX: x, leftZ: z, rightX: x, rightZ: z, alpha: 0, drawing: true, started: false });
      return;
    }
    const sideX = (-dz / step) * SKID.width * 0.5, sideZ = (dx / step) * SKID.width * 0.5;
    const startLeftX = trail.started ? trail.leftX : trail.x + sideX;
    const startLeftZ = trail.started ? trail.leftZ : trail.z + sideZ;
    const startRightX = trail.started ? trail.rightX : trail.x - sideX;
    const startRightZ = trail.started ? trail.rightZ : trail.z - sideZ;
    const leftX = x + sideX, leftZ = z + sideZ, rightX = x - sideX, rightZ = z - sideZ;
    const i = this.next;
    this.next = (this.next + 1) % SKID.segments;
    const p = this.positions.array;
    const pBase = i * 12;
    p[pBase] = startLeftX;
    p[pBase + 1] = trail.y;
    p[pBase + 2] = startLeftZ;
    p[pBase + 3] = startRightX;
    p[pBase + 4] = trail.y;
    p[pBase + 5] = startRightZ;
    p[pBase + 6] = leftX;
    p[pBase + 7] = y;
    p[pBase + 8] = leftZ;
    p[pBase + 9] = rightX;
    p[pBase + 10] = y;
    p[pBase + 11] = rightZ;
    const c = this.colours.array;
    const cBase = i * 16;
    c[cBase] = 0;
    c[cBase + 1] = 0;
    c[cBase + 2] = 0;
    c[cBase + 3] = trail.alpha;
    c[cBase + 4] = 0;
    c[cBase + 5] = 0;
    c[cBase + 6] = 0;
    c[cBase + 7] = trail.alpha;
    c[cBase + 8] = 0;
    c[cBase + 9] = 0;
    c[cBase + 10] = 0;
    c[cBase + 11] = alpha;
    c[cBase + 12] = 0;
    c[cBase + 13] = 0;
    c[cBase + 14] = 0;
    c[cBase + 15] = alpha;
    this.positions.addUpdateRange(pBase, 12);
    this.colours.addUpdateRange(cBase, 16);
    this.positions.needsUpdate = true;
    this.colours.needsUpdate = true;
    Object.assign(trail, { x, y, z, leftX, leftZ, rightX, rightZ, alpha, started: true });
  }
}
