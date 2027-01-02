import * as THREE from 'three';
import { glslNumber as number, glslVector as vector } from '../world/mirage/glsl.ts';

export const SKID = {
  segments: 3600,
  width: 0.36,
  height: 0.004,
  minStep: 0.25,
  maxStep: 4,
  opacity: 0.92,
  rubber: [0.013, 0.012, 0.011],
  edge: [0.14, 0.41],
  wander: { share: 0.18, perMetre: 0.45 },
  middle: { depth: 0.34, from: 0.05, to: 0.26 },
  streaks: { count: 9, perMetre: 0.35, depth: 0.38, lost: [0.25, 0.8] },
  patches: { perMetre: 1.1, depth: 0.32 },
  lap: 1000,
} as const;

const { wander, middle, streaks, patches } = SKID;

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
  shade: `float laid = vColor.r, across = vAcross + (rubberPatch(vec2(laid * ${number(wander.perMetre)}, 0.5)) - 0.5) * ${number(wander.share)}, off = abs(across - 0.5);
float torn = mix(rubberPatch(vec2(across * ${number(streaks.count)}, laid * ${number(streaks.perMetre)})), 0.5, smoothstep(${streaks.lost.map(number).join(', ')}, fwidth(vAcross) * ${number(streaks.count)}));
diffuseColor.rgb = ${vector(SKID.rubber)};
diffuseColor.a *= (1.0 - smoothstep(${SKID.edge.map(number).join(', ')}, off)) * (1.0 - ${number(middle.depth)} * (1.0 - smoothstep(${number(middle.from)}, ${number(middle.to)}, off))) * (1.0 - ${number(streaks.depth)} * torn) * (1.0 - ${number(patches.depth)} * rubberPatch(vRoad * ${number(patches.perMetre)}));`,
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
  along: number;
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
  private drawn = 0;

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
    geometry.setDrawRange(0, 0);
    this.material = new THREE.MeshBasicMaterial({ color: 0x000000, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
    this.material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${RUBBER.vertex}`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvAcross = aAcross;\nvRoad = position.xz;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${RUBBER.fragment}`).replace('#include <color_fragment>', `#include <color_fragment>\n${RUBBER.shade}`);
    };
    this.object = new THREE.Mesh(geometry, this.material);
    this.object.frustumCulled = false;
    for (let i = 0; i < wheels; i++) this.trails.push({ x: 0, y: SKID.height, z: 0, leftX: 0, leftZ: 0, rightX: 0, rightZ: 0, alpha: 0, along: i * SKID.maxStep, drawing: false, started: false });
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
    this.drawn = 0;
    this.object.geometry.setDrawRange(0, 0);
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
      Object.assign(trail, { x, y, z, leftX: x, leftZ: z, rightX: x, rightZ: z, alpha: 0, along: trail.along % SKID.lap, drawing: true, started: false });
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
    if (this.drawn < SKID.segments) {
      this.drawn++;
      this.object.geometry.setDrawRange(0, this.drawn * 6);
    }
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
    const along = trail.along + step;
    c[cBase] = trail.along;
    c[cBase + 1] = 0;
    c[cBase + 2] = 0;
    c[cBase + 3] = trail.alpha;
    c[cBase + 4] = trail.along;
    c[cBase + 5] = 0;
    c[cBase + 6] = 0;
    c[cBase + 7] = trail.alpha;
    c[cBase + 8] = along;
    c[cBase + 9] = 0;
    c[cBase + 10] = 0;
    c[cBase + 11] = alpha;
    c[cBase + 12] = along;
    c[cBase + 13] = 0;
    c[cBase + 14] = 0;
    c[cBase + 15] = alpha;
    this.positions.addUpdateRange(pBase, 12);
    this.colours.addUpdateRange(cBase, 16);
    this.positions.needsUpdate = true;
    this.colours.needsUpdate = true;
    Object.assign(trail, { x, y, z, leftX, leftZ, rightX, rightZ, alpha, along, started: true });
  }
}
