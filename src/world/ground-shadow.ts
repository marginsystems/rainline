import * as THREE from 'three';
import { smoothstep } from '../../sim/math.ts';
import { UNREFLECTED_LAYER } from '../render/reflection.ts';

export interface Foot {
  readonly half: readonly [across: number, along: number];
  readonly middle: number;
  readonly tyre: readonly [aside: number, front: number, rear: number];
  readonly gap: number;
}

export const GROUND_SHADOW = {
  height: 0.004,
  rim: 0.75,
  rimFade: 0.4,
  corner: 0.28,
  flank: 0.36,
  body: 0.92,
  print: { half: [0.1, 0.09], reach: 0.11, firm: 0.94 },
  opacity: 0.95,
  sunny: { body: 0.2, print: 0.6, away: [48, 72] },
  measure: { low: 0.75, touch: 0.03, floor: [0.45, 1], gap: [0.14, 0.42], hub: 0.6 },
  parked: { half: [0.92, 2.32], middle: 0, tyre: [0.77, 1.38, -1.36], gap: 0.17 },
  sheet: [104, 192],
} as const satisfies { readonly parked: Foot } & Record<string, unknown>;

const covered = (away: number, high: number): number => 0.5 - 0.5 * away / Math.hypot(away, high);

function outside(x: number, z: number, [wide, long]: readonly [number, number], corner: number): number {
  const across = Math.abs(x) - wide + corner, along = Math.abs(z) - long + corner;
  return Math.hypot(Math.max(across, 0), Math.max(along, 0)) + Math.min(Math.max(across, along), 0) - corner;
}

export function groundShadeAt(x: number, z: number, { half, middle, tyre: [aside, front, rear], gap }: Foot, lit = 0): number {
  const { corner, flank, body, print, sunny, rim, rimFade } = GROUND_SHADOW, along = z - middle, edge = outside(x, along, half, corner);
  const over = covered(edge, edge > 0 ? flank : gap) * body * (1 + (sunny.body - 1) * lit), hub = z > (front + rear) / 2 ? front : rear;
  const under = covered(outside(Math.abs(x) - aside, z - hub, print.half, 0), print.reach) * print.firm * (1 + (sunny.print - 1) * lit);
  return (1 - (1 - over) * (1 - under)) * smoothstep(0, rimFade, Math.min(half[0] + rim - Math.abs(x), half[1] + rim - Math.abs(along)));
}

export function groundShadowSheet(foot: Foot = GROUND_SHADOW.parked): Uint8Array<ArrayBuffer> {
  const { sheet: [wide, high], rim } = GROUND_SHADOW, data = new Uint8Array(wide * high * 4);
  for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) {
    const across = ((x + 0.5) / wide * 2 - 1) * (foot.half[0] + rim), along = (1 - (y + 0.5) / high * 2) * (foot.half[1] + rim) + foot.middle;
    data[(y * wide + x) * 4 + 3] = Math.round(groundShadeAt(across, along, foot) * 255);
  }
  return data;
}

export function groundShadowTexture(): THREE.DataTexture {
  const [wide, high] = GROUND_SHADOW.sheet, texture = new THREE.DataTexture(groundShadowSheet(), wide, high);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export function groundPlane({ half, middle }: Foot): THREE.BufferGeometry {
  const { rim } = GROUND_SHADOW;
  return new THREE.PlaneGeometry((half[0] + rim) * 2, (half[1] + rim) * 2).rotateX(-Math.PI / 2).translate(0, 0, middle);
}

export function footOf(scene: THREE.Object3D): Foot {
  const { low, touch, floor, gap, hub } = GROUND_SHADOW.measure, at = new THREE.Vector3(), ends = { front: 0, rear: 0, fronts: 0, rears: 0, aside: 0 };
  let wide = 0, front = 0, rear = 0, clear: number = gap[1];
  scene.updateMatrixWorld(true);
  scene.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || !(child.geometry instanceof THREE.BufferGeometry)) return;
    const place = child.geometry.getAttribute('position');
    for (let i = 0; i < place.count; i++) {
      const { x, y, z } = at.fromBufferAttribute(place, i).applyMatrix4(child.matrixWorld);
      if (y > low) continue;
      wide = Math.max(wide, Math.abs(x));
      front = Math.max(front, z);
      rear = Math.min(rear, z);
      if (Math.abs(x) < floor[0] && Math.abs(z) < floor[1]) clear = Math.min(clear, y);
      if (y > touch) continue;
      ends.aside += Math.abs(x);
      if (z > 0) { ends.front += z; ends.fronts += 1; } else { ends.rear += z; ends.rears += 1; }
    }
  });
  const touching = ends.fronts + ends.rears;
  return {
    half: [wide, (front - rear) / 2],
    middle: (front + rear) / 2,
    tyre: [touching > 0 ? ends.aside / touching : wide * hub, ends.fronts > 0 ? ends.front / ends.fronts : front * hub, ends.rears > 0 ? ends.rear / ends.rears : rear * hub],
    gap: Math.max(clear, gap[0]),
  };
}

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const pair = (value: readonly number[]): string => value.map(glsl).join(', ');
const SHARED = `
varying vec2 vFootAt;
varying float vFootFar;
flat varying vec2 vFootHalf;
flat varying vec4 vFootTyre;`;
const { rim, rimFade, corner, flank, body, print, sunny } = GROUND_SHADOW;

const FOOT_GLSL = `${SHARED}
uniform float uFootDay;
float footCover(float away, float high){ return 0.5 - 0.5 * away / sqrt(away * away + high * high); }
float footEdge(vec2 at, vec2 most, float round_){ vec2 way = abs(at) - most + round_; return length(max(way, 0.0)) + min(max(way.x, way.y), 0.0) - round_; }
float footShade(float lit){
  float edge = footEdge(vFootAt, vFootHalf, ${glsl(corner)}), hub = vFootAt.y > 0.5 * (vFootTyre.y + vFootTyre.z) ? vFootTyre.y : vFootTyre.z;
  float over = footCover(edge, edge > 0.0 ? ${glsl(flank)} : vFootTyre.w) * ${glsl(body)} * mix(1.0, ${glsl(sunny.body)}, lit);
  float under = footCover(footEdge(vec2(abs(vFootAt.x) - vFootTyre.x, vFootAt.y - hub), vec2(${pair(print.half)}), 0.0), ${glsl(print.reach)}) * ${glsl(print.firm)} * mix(1.0, ${glsl(sunny.print)}, lit);
  vec2 left = vFootHalf + ${glsl(rim)} - abs(vFootAt);
  return (1.0 - (1.0 - over) * (1.0 - under)) * smoothstep(0.0, ${glsl(rimFade)}, min(left.x, left.y));
}`;

const OUTPUT = 'gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );';
const SHADED = `float footLit = 0.0;
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  footLit = getShadowMask() * uFootDay * (1.0 - smoothstep(${pair(sunny.away)}, vFootFar));
#endif
gl_FragColor = vec4(color, opacity * footShade(footLit));`;

function swap(source: string, target: string, next: string): string {
  if (!source.includes(target)) throw new Error(`the ground shadow shader has no ${target}`);
  return source.replace(target, () => next);
}

export const groundVertex = (source: string): string => swap(swap(source, '#include <common>', `#include <common>\nattribute vec4 aFoot;${SHARED}`), '#include <project_vertex>', `#include <project_vertex>
vec2 footSize = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[2].xyz));
vFootAt = position.xz * footSize;
vFootHalf = footSize * 0.5 - ${glsl(rim)};
vFootTyre = aFoot;
vFootFar = -mvPosition.z;`);

export const groundFragment = (source: string): string => swap(swap(source, '#include <common>', `#include <common>\n${FOOT_GLSL}`), OUTPUT, SHADED);

export function groundShadowMaterial(day: THREE.IUniform<number>): THREE.ShadowMaterial {
  const material = new THREE.ShadowMaterial({ opacity: GROUND_SHADOW.opacity, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  material.customProgramCacheKey = () => 'ground-shadow';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFootDay = day;
    shader.vertexShader = groundVertex(shader.vertexShader);
    shader.fragmentShader = groundFragment(shader.fragmentShader);
  };
  return material;
}

export interface GroundShadows {
  readonly mesh: THREE.InstancedMesh;
  setDay(day: number): void;
  begin(): void;
  put(ground: THREE.Vector3, turned: THREE.Quaternion, foot: Foot): void;
  end(): void;
}

export function createGroundShadows(most: number): GroundShadows {
  const day = { value: 0 }, feet = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage), mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), groundShadowMaterial(day), most);
  const matrix = new THREE.Matrix4(), at = new THREE.Vector3(), size = new THREE.Vector3();
  let count = 0, before = 0;
  mesh.geometry.setAttribute('aFoot', feet);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.name = 'ground-shadow';
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.layers.set(UNREFLECTED_LAYER);
  return {
    mesh,
    setDay(next) { day.value = next; },
    begin() { count = 0; },
    put(ground, turned, { half, middle, tyre: [aside, front, rear], gap }) {
      if (count >= most) return;
      at.set(0, GROUND_SHADOW.height, middle).applyQuaternion(turned).add(ground);
      mesh.setMatrixAt(count, matrix.compose(at, turned, size.set((half[0] + rim) * 2, 1, (half[1] + rim) * 2)));
      feet.setXYZW(count, aside, front - middle, rear - middle, gap);
      count += 1;
    },
    end() {
      mesh.count = count;
      if (count > 0 || before > 0) mesh.instanceMatrix.needsUpdate = feet.needsUpdate = true;
      before = count;
    },
  };
}
