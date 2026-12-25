import * as THREE from 'three';
import { clamp, lerp } from '../../../sim/math.ts';
import type { SpeciesName } from './flora.ts';
import { glslNumber } from './glsl.ts';
import type { Kit, KitMesh } from './kit.ts';
import type { Triple } from './solid.ts';

export const LEVEL_NAMES = ['near', 'mid', 'far', 'speck'] as const;
export const LEAF_CUT = 0.5;

const LARGEST_CARD = 0.42, TRUNK_SHARE = 0.25;

type Pair = readonly [number, number];

export interface LevelLook {
  readonly leaf: number;
  readonly foot: number;
  readonly top: number;
  readonly tall: number;
  readonly cut: Pair;
  readonly blur: Pair;
  readonly hues: readonly [Triple, Triple];
  readonly turned: boolean;
}

export interface Crown {
  readonly base: number;
  readonly high: number;
}

export interface Body {
  readonly middle: Triple;
  readonly half: Triple;
}

export const ROUND = { leafy: 0.5, least: 0.05, flat: 0.1 } as const;

export const ROUNDED: Readonly<Record<SpeciesName, number>> = {
  umbrella: 0.62, cypress: 0.6, olive: 0.62, vine: 0.34, bougain: 0.5, agave: 0, grass: 0, scrub: 0.56, lucida: 0.46, burchell: 0.5, rooibos: 0, didelta: 0.32, straw: 0, pot: 0,
};

const PLAIN: Triple = [1, 1, 1];
const look = ([leaf, foot, top, tall]: readonly [number, number, number, number], cut: Pair, blur: Pair, hues: readonly [Triple, Triple] = [PLAIN, PLAIN], turned = false): LevelLook => ({ leaf, foot, top, tall, cut, blur, hues, turned });

export const FLORA_LEVELS: Readonly<Record<SpeciesName, readonly LevelLook[]>> = {
  umbrella: [
    look([1, 1, 1, 1], [0.42, 0.42], [5.01, 6.18]),
    look([0.76, 1, 1.18, 1.14], [0.42, 0.38], [6.43, 8.02], [[1.09, 1.16, 1.15], [1.01, 1.08, 1.08]]),
    look([0.83, 1, 1.18, 1.12], [0.42, 0.3], [7.38, 8.84], [[0.99, 1.07, 1.06], [0.94, 1.01, 1.01]]),
    look([1.05, 1, 1.22, 1.07], [0.42, 0.34], [7.6, 8.64], [[0.97, 1.04, 1.03], [0.97, 1.04, 1.03]]),
  ],
  cypress: [
    look([1, 1, 1, 1], [0.42, 0.42], [4.63, 5.78]),
    look([0.76, 1.05, 1.09, 1.02], [0.42, 0.38], [5.48, 7.07], [[1.18, 1.18, 1.18], [1, 1.09, 0.98]]),
    look([1.48, 1.72, 1.3, 0.93], [0.38, 0.34], [5.46, 7.18], [[1.56, 1.53, 1.55], [1.69, 1.72, 1.68]], true),
    look([1.18, 1.18, 1, 0.88], [0.38, 0.22], [6.81, 7.9], [[1.43, 1.43, 1.42], [1.43, 1.43, 1.42]], true),
  ],
  olive: [
    look([1, 1, 1, 1], [0.42, 0.38], [5.18, 6.33]),
    look([1.12, 1, 1, 1], [0.42, 0.34], [5.54, 7.13], [[1.05, 1.04, 1.05], [1.03, 1.04, 1.06]]),
    look([1.26, 1.24, 0.88, 1.07], [0.18, 0.22], [5.93, 7.59], [[0.99, 0.99, 1.05], [0.94, 1.04, 1.2]]),
    look([1, 1, 1, 1.05], [0.22, 0.22], [7.01, 8.22], [[0.88, 0.9, 0.98], [0.88, 0.9, 0.98]]),
  ],
  vine: [
    look([1, 1, 1, 1], [0.42, 0.42], [3.97, 5.14]),
    look([0.88, 1, 1, 1], [0.38, 0.34], [5.31, 6.78], [[1.12, 1.13, 1.11], [1.05, 1.14, 1]]),
    look([1.41, 1, 0.76, 1], [0.3, 0.3], [5.33, 6.87], [[1, 0.96, 0.94], [1.01, 1, 0.92]]),
    look([0.88, 1.12, 0.88, 1], [0.34, 0.3], [6.31, 7.86], [[1.01, 0.97, 0.93], [0.89, 0.92, 0.8]]),
  ],
  bougain: [
    look([1, 1, 1, 1], [0.42, 0.38], [4.57, 5.73]),
    look([1.07, 1, 0.93, 0.98], [0.42, 0.34], [5.24, 6.64], [[1.12, 1.18, 1.12], [1.16, 1.09, 1.16]]),
    look([1.48, 1, 1.12, 1], [0.18, 0.22], [5.83, 7.21], [[1.31, 1.36, 1.32], [1.43, 0.85, 1.49]]),
    look([1, 0.88, 0.88, 1], [0.18, 0.12], [6.48, 7.67], [[1.25, 1.03, 1.28], [1.37, 0.74, 1.44]]),
  ],
  agave: [
    look([1, 1, 1, 1], [0.42, 0.42], [3.38, 4.53]),
    look([1, 1, 1, 1], [0.42, 0.42], [4.53, 5.89], [[1, 0.99, 0.98], [0.98, 0.99, 1]]),
    look([1, 1.19, 0.76, 1.05], [0.34, 0.1], [5.86, 7.16], [[1.3, 1.35, 1.39], [1.34, 1.47, 1.61]]),
    look([1, 1.35, 0.85, 1.12], [0.34, 0.15], [6.87, 7.94], [[1.11, 1.16, 1.23], [1.14, 1.24, 1.37]]),
  ],
  grass: [
    look([1, 1, 1, 1], [0.42, 0.42], [2.15, 3.29]),
    look([1, 1.24, 0.76, 1], [0.38, 0.34], [3.05, 4.65], [[1.07, 1.07, 1.07], [1.09, 1.1, 1.11]]),
    look([1, 1.05, 0.76, 0.97], [0.42, 0.34], [4.35, 5.91], [[1.2, 1.22, 1.28], [1.21, 1.21, 1.28]]),
    look([1, 1, 0.95, 1.12], [0.22, 0.15], [5.9, 7.26], [[1.33, 1.33, 1.37], [1.41, 1.4, 1.36]]),
  ],
  scrub: [
    look([1, 1, 1, 1], [0.42, 0.42], [3.34, 4.51]),
    look([1.07, 1, 1.02, 1.02], [0.42, 0.3], [4.02, 5.63], [[1.13, 1.12, 1.1], [1.11, 1.12, 1.08]]),
    look([1.53, 1.3, 0.88, 1.12], [0.18, 0.22], [5.29, 6.81], [[1.1, 1.13, 1.12], [1.15, 1.22, 1.11]]),
    look([1, 1.18, 1.12, 1.05], [0.18, 0.18], [6.43, 8.1], [[1.07, 1.12, 1.05], [1.09, 1.26, 0.97]]),
  ],
  lucida: [
    look([1, 1, 1, 1], [0.42, 0.42], [4.2, 5.35]),
    look([1.12, 1, 1, 1], [0.42, 0.38], [4.96, 6.83], [[1.01, 0.95, 1.09], [0.99, 0.97, 1.01]]),
    look([1.4, 1.07, 0.76, 0.98], [0.42, 0.34], [5.96, 7.36], [[0.95, 0.88, 1.06], [0.9, 0.87, 0.96]]),
    look([1.6, 1, 1, 1], [0.18, 0.18], [6.85, 8.46], [[0.87, 0.81, 0.94], [0.92, 0.92, 0.94]]),
  ],
  burchell: [
    look([1, 1, 1, 1], [0.42, 0.7], [3.1, 4.25]),
    look([0.88, 0.93, 1, 0.97], [0.62, 0.3], [3.65, 5.48], [[1.02, 0.97, 1.1], [1.07, 1.02, 1.13]]),
    look([1.18, 1.05, 0.88, 0.98], [0.18, 0.12], [4.98, 6.3], [[1.03, 1, 1.1], [0.99, 0.97, 1.08]]),
    look([2.26, 1, 1, 0.95], [0.18, 0.08], [5.36, 7.1], [[1.06, 1.03, 1.15], [1.1, 1.09, 1.19]]),
  ],
  rooibos: [
    look([1, 1, 1, 1], [0.42, 0.38], [3.77, 4.85]),
    look([1, 1.05, 0.95, 1], [0.42, 0.26], [4.01, 5.55], [[0.92, 0.95, 1.04], [0.89, 0.9, 1.06]]),
    look([1, 1.12, 1, 1], [0.34, 0.22], [4.54, 5.85], [[0.93, 0.94, 1.09], [1.01, 1.03, 1.23]]),
    look([1, 1.3, 1, 1], [0.22, 0.12], [5.5, 6.5], [[0.97, 0.98, 1.06], [0.95, 0.99, 1.02]]),
  ],
  didelta: [
    look([1, 1, 1, 1], [0.42, 0.42], [3.63, 4.78]),
    look([1, 1.12, 1, 1], [0.42, 0.12], [4.48, 6.24], [[1.03, 1.01, 1.14], [0.96, 0.97, 0.95]]),
    look([1, 0.95, 1, 1], [0.26, 0.12], [5.14, 6.7], [[1.01, 1, 1.07], [0.92, 0.95, 0.87]]),
    look([1, 0.88, 1, 1], [0.26, 0.3], [5.74, 7.44], [[1.01, 1, 1.12], [0.9, 0.93, 0.89]]),
  ],
  straw: [
    look([1, 1, 1, 1], [0.42, 0.26], [4.48, 5.6]),
    look([1, 1, 1.23, 1], [0.22, 0.1], [5.54, 7.51], [[0.96, 0.96, 0.95], [0.96, 0.96, 0.95]]),
    look([1, 1.37, 1.35, 1.12], [0.18, 0.1], [7.05, 7.57], [[0.93, 0.92, 0.91], [0.93, 0.92, 0.91]]),
    look([1, 0.83, 1.29, 1.05], [0.18, 0.1], [6, 7.6], [[0.91, 0.91, 0.9], [0.91, 0.91, 0.9]]),
  ],
  pot: LEVEL_NAMES.map(() => look([1, 1, 1, 1], [0.42, 0.42], [4, 5])),
};

export function cardRoots(count: number, index: THREE.BufferAttribute): Int32Array {
  const parent = Int32Array.from({ length: count }, (_, i) => i);
  const root = (from: number): number => {
    let at = from;
    for (let up = parent[at] ?? at; up !== at; up = parent[at] ?? at) {
      parent[at] = parent[up] ?? up;
      at = parent[at] ?? up;
    }
    return at;
  };
  for (let i = 0; i < index.count; i += 3) for (const next of [index.getX(i + 1), index.getX(i + 2)]) parent[root(next)] = root(index.getX(i));
  return parent.map((_, i) => root(i));
}

export function growCards(positions: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, index: THREE.BufferAttribute, factor: number, longest: number): void {
  const roots = cardRoots(positions.count, index), cards = new Map<number, THREE.Box3>(), corner = new THREE.Vector3(), middle = new THREE.Vector3();
  for (let i = 0; i < positions.count; i++) {
    const card = cards.get(roots[i] ?? i) ?? new THREE.Box3();
    cards.set(roots[i] ?? i, card.expandByPoint(corner.fromBufferAttribute(positions, i)));
  }
  for (let i = 0; i < positions.count; i++) {
    const card = cards.get(roots[i] ?? i);
    if (!card || card.min.distanceTo(card.max) > longest) continue;
    corner.fromBufferAttribute(positions, i).sub(card.getCenter(middle)).multiplyScalar(factor).add(middle);
    positions.setXYZ(i, corner.x, corner.y, corner.z);
  }
}

export function swell(positions: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, { foot, top, tall }: Pick<LevelLook, 'foot' | 'top' | 'tall'>, { base, high }: Crown): void {
  for (let i = 0; i < positions.count; i++) {
    const y = positions.getY(i), wide = lerp(foot, top, clamp((y - base) / Math.max(high - base, 0.001), 0, 1));
    positions.setXYZ(i, positions.getX(i) * wide, y > base ? base + (y - base) * tall : y, positions.getZ(i) * wide);
  }
}

export function reachCrown(positions: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, { base, high }: Crown): void {
  const wanted = lerp(base, high, TRUNK_SHARE);
  let top = 0;
  for (let i = 0; i < positions.count; i++) top = Math.max(top, positions.getY(i));
  if (top > 0 && top < wanted) for (let i = 0; i < positions.count; i++) positions.setY(i, positions.getY(i) * wanted / top);
}

export function turnOut(geometry: THREE.BufferGeometry): void {
  const positions = geometry.getAttribute('position'), normals = geometry.getAttribute('normal'), index = geometry.getIndex(), corner = new THREE.Vector3(), across = new THREE.Vector3(), along = new THREE.Vector3(), way = new THREE.Vector3(), one = new THREE.Vector3();
  if (!index) return;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    corner.fromBufferAttribute(positions, a);
    across.fromBufferAttribute(positions, b).sub(corner);
    along.fromBufferAttribute(positions, c).sub(corner);
    way.fromBufferAttribute(normals, a).add(one.fromBufferAttribute(normals, b)).add(one.fromBufferAttribute(normals, c));
    if (across.cross(along).dot(way) >= 0) continue;
    index.setX(i + 1, c);
    index.setX(i + 2, b);
  }
}

export function roundOut(geometry: THREE.BufferGeometry, { middle: [mx, my, mz], half: [hx, hy, hz] }: Body, share: number): void {
  if (share === 0 || !geometry.hasAttribute('normal')) return;
  const positions = geometry.getAttribute('position'), normals = geometry.getAttribute('normal'), colour = geometry.hasAttribute('color') ? geometry.getAttribute('color') : null;
  for (let i = 0; i < normals.count; i++) {
    if (colour && colour.getZ(i) < ROUND.leafy) continue;
    const ox = (positions.getX(i) - mx) / (hx * hx), oy = (positions.getY(i) - my) / (hy * hy), oz = (positions.getZ(i) - mz) / (hz * hz), out = share / Math.max(Math.hypot(ox, oy, oz), ROUND.least);
    const nx = normals.getX(i), ny = normals.getY(i), nz = normals.getZ(i), own = (1 - share) / Math.max(Math.hypot(nx, ny, nz), ROUND.least);
    const x = nx * own + ox * out, y = ny * own + oy * out, z = nz * own + oz * out, long = Math.hypot(x, y, z);
    if (long > ROUND.flat) normals.setXYZ(i, x / long, y / long, z / long);
  }
}

function boxOf(parts: readonly KitMesh[]): THREE.Box3 {
  const box = new THREE.Box3();
  for (const { material, geometry } of parts) if (material === 'leaf') {
    geometry.computeBoundingBox();
    if (geometry.boundingBox) box.union(geometry.boundingBox);
  }
  return box;
}

const crownOf = ({ min, max }: THREE.Box3): Crown => ({ base: Math.max(0, min.y), high: max.y });

export function bodyOf(box: THREE.Box3): Body {
  const { x, y, z } = box.getCenter(new THREE.Vector3()), half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  return { middle: [x, y, z], half: [Math.max(half.x, ROUND.least), Math.max(half.y, ROUND.least), Math.max(half.z, ROUND.least)] };
}

function mark(geometry: THREE.BufferGeometry, level: number): void {
  if (!geometry.hasAttribute('color')) return;
  const colour = geometry.getAttribute('color');
  for (let i = 0; i < colour.count; i++) colour.setW(i, level / (LEVEL_NAMES.length - 1));
}

export function shapeLevels(name: SpeciesName, kit: Kit): Kit {
  for (const [piece, parts] of kit) {
    const [species = '', variant = '', step = ''] = piece.split('-'), level = LEVEL_NAMES.findIndex((known) => known === step), shape = FLORA_LEVELS[name][level], box = boxOf(kit.get(`${species}-${variant}-near`) ?? []), crown = crownOf(box), body = bodyOf(box);
    if (!shape) continue;
    for (const { material, geometry } of parts) {
      const positions = geometry.getAttribute('position'), index = geometry.getIndex();
      mark(geometry, level);
      if (level > 0 && material !== 'leaf') reachCrown(positions, crown);
      if (material !== 'leaf') continue;
      if (level > 0) {
        if (shape.turned) turnOut(geometry);
        if (index && shape.leaf !== 1) growCards(positions, index, shape.leaf, crown.high * LARGEST_CARD);
        swell(positions, shape, crown);
        geometry.computeBoundingSphere();
      }
      roundOut(geometry, body, ROUNDED[name]);
    }
  }
  return kit;
}

export const LEVEL_GLSL = {
  cutPars: `uniform vec4 uLevelCut[${LEVEL_NAMES.length}];`,
  cut: (tone: string): string => `vec2 cutTexels = fwidth(vMapUv) * vec2(textureSize(map, 0));
int cutLevel = int(${tone} * ${glslNumber(LEVEL_NAMES.length - 1)} + 0.5);
vec4 cutting = uLevelCut[cutLevel];
float cutBlur = clamp((log2(max(max(cutTexels.x, cutTexels.y), 1.0)) - cutting.z) / (cutting.w - cutting.z), 0.0, 1.0);
diffuseColor.a *= ${glslNumber(LEAF_CUT)} / mix(cutting.x, cutting.y, cutBlur);`,
  huePars: `uniform vec3 uLevelHue[${LEVEL_NAMES.length * 2}];`,
  hue: `diffuseColor.rgb *= mix(uLevelHue[cutLevel], uLevelHue[cutLevel + ${LEVEL_NAMES.length}], cutBlur);`,
} as const;

export const levelCuts = (name: SpeciesName): THREE.IUniform<THREE.Vector4[]> => ({ value: FLORA_LEVELS[name].map(({ cut, blur }) => new THREE.Vector4(...cut, ...blur)) });
export const levelHues = (name: SpeciesName): THREE.IUniform<THREE.Vector3[]> => ({ value: [0, 1].flatMap((end) => FLORA_LEVELS[name].map(({ hues }) => new THREE.Vector3(...hues[end] ?? PLAIN))) });
