import * as THREE from 'three';
import { cardRoots } from './flora-levels.ts';
import { WILD, WILD_GLSL, type WildGlsl } from './flora-wild.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';
import type { Kit } from './kit.ts';

type Pair = readonly [number, number];
type Cell = readonly [number, number, number, number];

export const VINE_ROW = {
  half: 0.82,
  deep: [0.36, 0.6],
  crown: [0.55, 1.6],
  foot: 0.24,
  tall: [0.42, 0.96],
  vigour: [0.8, 1.1],
  lump: { metres: 0.95, spread: [0.15, 0.85] },
  clump: { metres: 0.4, climbs: [1.9, -1.5], apart: 9 },
  gap: { shares: [0.75, 0.25], from: [0.46, 0.22], soft: 0.07 },
  shoot: { from: 0.88, metres: [0.1, 0.36] },
  hang: { until: [0.1, 0.24], metres: 0.2 },
  card: [0.8, 1.25],
  lots: [17.3, 41.7, 91.1],
  climb: [0.8, -0.6],
  tone: { dark: [0.52, 0.54, 0.47], light: [1.03, 0.98, 0.87], own: 0.8, clump: 0.4 },
  dry: { share: 0.06, most: 0.45 },
  light: [0.62, 1.12],
  wide: 1.5,
  beside: { metres: 5, rise: 0.9 },
  stray: 0.35,
} as const;

export const VINE_CELLS = {
  sheet: 4096,
  shoots: [[1220, 0, 1668, 608], [1097, 1336, 1536, 1944]],
  leaves: [[2408, 588, 2856, 1132], [2632, 0, 3080, 544], [2632, 0, 3080, 544], [1980, 3100, 2428, 3644]],
  single: { of: 5, first: 3, size: 0.74 },
  golden: 0.618034,
} as const satisfies { readonly shoots: readonly Cell[]; readonly leaves: readonly Cell[] } & Record<string, unknown>;

export interface VinePlace {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly seed: number;
}

export function rowYaws(places: readonly VinePlace[]): number[] {
  const { beside, stray } = VINE_ROW;
  return places.map((place, i) => {
    const near = (one: VinePlace | undefined): VinePlace | null => (one && Math.hypot(one.x - place.x, one.z - place.z) < beside.metres && Math.abs(one.y - place.y) < beside.rise ? one : null), before = near(places[i - 1]), after = near(places[i + 1]);
    if (!before && !after) return place.yaw;
    const first = before ?? place, last = after ?? place;
    return Math.atan2(first.z - last.z, last.x - first.x) + (place.seed > 0.5 ? Math.PI : 0) + ((place.seed * 7) % 1 - 0.5) * stray;
  });
}

interface Card {
  readonly box: THREE.Box3;
  readonly uv: THREE.Box2;
  readonly corners: number[];
}

function cardsOf(geometry: THREE.BufferGeometry, index: THREE.BufferAttribute): Card[] {
  const positions = geometry.getAttribute('position'), uvs = geometry.getAttribute('uv'), cards = new Map<number, Card>(), corner = new THREE.Vector3(), flat = new THREE.Vector2();
  cardRoots(positions.count, index).forEach((root, i) => {
    const card = cards.get(root) ?? { box: new THREE.Box3(), uv: new THREE.Box2(), corners: [] };
    card.box.expandByPoint(corner.fromBufferAttribute(positions, i));
    card.uv.expandByPoint(flat.set(uvs.getX(i), uvs.getY(i)));
    card.corners.push(i);
    cards.set(root, card);
  });
  return [...cards.values()];
}

export function cellOf(level: string, order: number): { readonly cell: Cell; readonly size: number } | null {
  const { shoots, leaves, single } = VINE_CELLS;
  if (level !== 'far' && level !== 'speck') return null;
  const alone = level === 'far' && order % single.of < single.first, cells: readonly Cell[] = alone ? leaves : shoots, cell = cells[order % cells.length];
  return cell ? { cell, size: alone ? single.size : 1 } : null;
}

export function looseVines(kit: Kit): Kit {
  for (const [piece, parts] of kit) for (const { material, geometry } of parts) {
    const index = geometry.getIndex(), level = piece.split('-')[2] ?? '';
    if (material !== 'leaf' || !index) continue;
    const positions = geometry.getAttribute('position'), uvs = geometry.getAttribute('uv'), own = new Float32Array(positions.count * 4), middle = new THREE.Vector3();
    cardsOf(geometry, index).forEach(({ box, uv, corners }, order) => {
      const held = cellOf(level, order), { sheet, golden } = VINE_CELLS;
      box.getCenter(middle);
      for (const i of corners) {
        own.set([middle.x, middle.y, middle.z, (order * golden) % 1], i * 4);
        if (!held) continue;
        const [left, top, right, bottom] = held.cell, across = (uvs.getX(i) - uv.min.x) / (uv.max.x - uv.min.x), down = (uvs.getY(i) - uv.min.y) / (uv.max.y - uv.min.y);
        uvs.setXY(i, (left + across * (right - left)) / sheet, (top + down * (bottom - top)) / sheet);
        positions.setXYZ(i, middle.x + (positions.getX(i) - middle.x) * held.size, middle.y + (positions.getY(i) - middle.y) * held.size, middle.z + (positions.getZ(i) - middle.z) * held.size);
      }
    });
    geometry.setAttribute('aCard', new THREE.BufferAttribute(own, 4));
  }
  return kit;
}

const step = ([from, to]: Pair, value: string): string => `smoothstep(${n(from)}, ${n(to)}, ${value})`;
const between = ([from, to]: Pair, share: string): string => `mix(${n(from)}, ${n(to)}, ${share})`;
const { vine } = WILD, { half, deep, crown, foot, tall, vigour, lump, clump, gap, shoot, hang, card, lots, climb, tone, dry, light, wide } = VINE_ROW;

const LEAF_BODY = `vec3 vineRoot = instanceMatrix[3].xyz, vineLeaf = transformed - aCard.xyz;
float vineWide = length(instanceMatrix[0].xyz), vineTall = length(instanceMatrix[1].xyz), vineOwn = wildHash(vineRoot.xz * ${n(WILD.own[0])}), vineOther = wildHash(vineRoot.zx * ${n(WILD.own[1])});
float vineStrength = ${step(vine.spread, `${n(vine.shares[0])} * (0.5 + 0.25 * (${vine.patch.map((way) => `sin(dot(vineRoot.xz, ${v(way)}))`).join(' + ')})) + ${n(vine.shares[1])} * (0.5 + 0.5 * sin(dot(vineRoot.yx, ${v(vine.row)}))) + ${n(vine.shares[2])} * vineOwn`)};
vec3 vineLots = fract(aCard.w * ${v(lots)} + vec3(vineOwn, 0.0, vineOther));
float vineHigh = clamp((aCard.y - ${n(crown[0])}) / ${n(+(crown[1] - crown[0]).toFixed(3))}, 0.0, 1.0);
vec2 vineOn = vec2((vineLots.x * 2.0 - 1.0) * ${n(half)}, aCard.z * ${between(deep, 'vineOwn')}) / vineWide;
vec2 vineSpot = (instanceMatrix * vec4(vineOn.x, 0.0, vineOn.y, 1.0)).xz + vineRoot.y * ${v(climb)};
float vineLump = wildNoise(vineSpot / ${n(lump.metres)}), vineClump = wildNoise(vineSpot / ${n(clump.metres)} + vineHigh * ${v(clump.climbs)} + ${v([clump.apart, 0])});
float vineRise = ${n(foot)} + vineHigh * ${between(tall, step(lump.spread, 'vineLump'))} * ${between(vigour, 'vineStrength')} + ${step([shoot.from, 1], 'vineLots.z')} * ${between(shoot.metres, 'vineLots.x')} - (1.0 - ${step(hang.until, 'vineLots.z')}) * ${n(hang.metres)};
float vineKept = ${step([-gap.soft, gap.soft], `vineClump * ${n(gap.shares[0])} + vineLump * ${n(gap.shares[1])} - ${between(gap.from, `vineStrength * step(${n(vine.bare.share)}, vineOther)`)}`)} * ${between(card, 'vineLots.y')};
transformed = vec3(vineOn.x, vineRise / vineTall, vineOn.y) + vineLeaf * vineKept;
vWild = vec4(1.0, clamp(0.5 + (vineLots.y - 0.5) * ${n(tone.own)} + (vineClump - 0.5) * ${n(tone.clump)}, 0.0, 1.0), step(1.0 - ${n(dry.share)}, vineLots.z) * ${n(dry.most)}, vineHigh);`;

export const VINE_LEAVES: WildGlsl = {
  ...WILD_GLSL.vine,
  wide,
  declare: `${WILD_GLSL.vine.declare}\nattribute vec4 aCard;`,
  body: (part, seen) => (part === 'leaf' ? LEAF_BODY : WILD_GLSL.vine.body(part, seen)),
  cut: '',
  tone: `diffuseColor.rgb *= mix(${v(tone.dark)}, ${v(tone.light)}, clamp(vWild.y, 0.0, 1.0));
diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) * ${v(vine.dry.colour)}, clamp(vWild.z, 0.0, 1.0));`,
  lit: `reflectedLight.directDiffuse *= mix(${between(light, 'clamp(vWild.w, 0.0, 1.0)')}, 1.0, uTurn);`,
};
