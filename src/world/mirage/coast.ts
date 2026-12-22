import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, lerp, smoothstep } from '../../../sim/math.ts';
import { STATION } from '../../../sim/mirage/course.ts';
import { nightPhase } from '../../../sim/mirage/world.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { seededRandom } from '../random.ts';
import { surfaceMaps, surfaceUrl, tiledTexture, type SurfaceMaps, type SurfaceName } from '../surfaces.ts';
import { SIDE_FACES, takesLight, WALL_FACES } from './baked.ts';
import { finish, type FinishOptions, type MirageUniforms } from './finish.ts';
import { coarseLocator, harbourLevel, harbourSite, headlandHeight, hillHeight, LAND, layeredNoise, smoothNoise } from './ground-plan.ts';
import { chevronTexture, muralTexture, MURALS } from './murals.ts';
import { extrude, tileAt, type ProfilePoint } from './place.ts';
import { createTileField, type Tile } from './tiles.ts';
import { tunnelProfile } from './tunnel.ts';

export const COAST = {
  harbourUntil: 1868,
  gridMetres: 12,
  gridHalf: 1080,
  nightCut: 60,
  ridge: { from: 640, to: 1400, turns: 150, rings: 12, height: 215 },
  cliffLaterals: [12.95, 13.05, 13.3, 13.7, 14.3, 15.1, 16.2],
  cliffHeights: [-0.4, 1.9, 4.2, 6.5, 8.6, 10.2, 11],
  bankLaterals: [15.6, 17.5, 20.5, 24.5, 29, 35, 44],
  bankHeights: [10.2, 11.5, 13.1, 15.4, 18, 21.6, 27],
  terraceRise: 1.12,
  terraceRun: 1.95,
  terraceSteps: 17,
  shoreLaterals: [-12.7, -13.1, -14.5, -17, -21, -28],
  shoreHeights: [-0.2, -3.4, -6.2, -9, -12.5, -22],
  parapet: { lateral: -12.72, height: 0.98, thickness: 0.5, metres: 2.6, jitter: 24 },
  ochre: [3.3, 2.95, 2.5],
  darkRock: [2.5, 2.3, 2.1],
  plaster: [1.5, 1.12, 0.76],
  stone: [1.42, 1.2, 0.94],
  hillTint: [0.98, 0.9, 0.6],
  terraceTint: [0.86, 0.9, 0.46],
  verge: { from: 10.7, lift: 0.014, tint: [0.92, 0.76, 0.56] },
  scrub: { metres: 4.4, cover: 0.62, lean: 0.95 },
  ridgeTint: [0.8, 0.78, 0.62],
  headland: [44, 30, 20, 15, 11, 6, 0, -6, -11, -15, -20, -28, -38, -50, -64, -80, -98, -118, -134],
} as const;

type Tint = readonly [number, number, number];
const shade = (tint: Tint): THREE.Color => new THREE.Color().setRGB(...tint);

const matte = (name: SurfaceName, repeat: number): Pick<SurfaceMaps, 'map' | 'normalMap'> => ({ map: tiledTexture(surfaceUrl(name, 'diff'), true, repeat, repeat), normalMap: tiledTexture(surfaceUrl(name, 'nor_gl'), false, repeat, repeat) });

const DAY_SPANS: readonly (readonly [number, number])[] = [[STATION.shoreFrom + 26, 2595.6 + STATION.tunnelFrom], [STATION.tunnelTo, 930]];

const ROCK = `float rockGrey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
float rockBand = sin(vMirage.y * 2.1 + sin(vMirage.x * 0.07) * 2.0 + sin(vMirage.z * 0.09) * 2.0) * 0.5 + 0.5;
diffuseColor.rgb = mix(rockGrey * vec3(1.16, 1.0, 0.8), diffuseColor.rgb, 0.26) * (0.86 + 0.26 * rockBand);`;

const SCRUB_PARS = `float scrubHash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float scrubNoise(vec2 p){
  vec2 cell = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(scrubHash(cell), scrubHash(cell + vec2(1.0, 0.0)), f.x), mix(scrubHash(cell + vec2(0.0, 1.0)), scrubHash(cell + vec2(1.0, 1.0)), f.x), f.y);
}
vec4 scrubBushes(vec2 place, float cover){
  vec2 grid = place - 0.5, base = floor(grid), inside = grid - base;
  vec4 best = vec4(0.0);
  float shade = 0.0;
  for (int i = 0; i < 2; i++) for (int j = 0; j < 2; j++) {
    vec2 step2 = vec2(float(i), float(j)), cell = base + step2;
    float who = scrubHash(cell + 0.37), other = scrubHash(cell + 5.11);
    if (who > cover) continue;
    float reach = mix(0.24, 0.5, other);
    vec2 way = inside - step2 - (vec2(scrubHash(cell + 1.7), scrubHash(cell + 2.9)) - 0.5) * 0.5;
    float far = dot(way, way) / (reach * reach);
    vec2 thrown = way + vec2(0.16, 0.2);
    shade = max(shade, 1.0 - smoothstep(0.5, 1.3, dot(thrown, thrown) / (reach * reach)));
    if (far >= 1.0) continue;
    float tall = sqrt(1.0 - far) * reach;
    if (tall > best.x) best = vec4(tall, way / reach, other);
  }
  return best.x > 0.0 ? vec4(best.yz, 1.0, best.w) : vec4(0.0, 0.0, -shade, 0.0);
}`;

const scrub = (cover: number): string => `vec2 scrubPlace = vMirage.xz + vec2(vMirage.y * 0.55, vMirage.y * -0.4);
float scrubFoot = length(fwidth(scrubPlace)) / ${COAST.scrub.metres.toFixed(1)}, scrubClear = 1.0 - smoothstep(0.12, 0.62, scrubFoot);
float scrubPatch = scrubNoise(scrubPlace * 0.021) * 0.62 + scrubNoise(scrubPlace * 0.067 + 9.0) * 0.38;
float scrubCover = clamp((scrubPatch - 0.3) * 2.6, 0.06, 1.0) * ${cover.toFixed(2)};
float scrubGrey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
vec3 scrubDry = mix(diffuseColor.rgb, scrubGrey * vec3(1.22, 1.0, 0.66), 0.62) * mix(1.12, 0.82, scrubNoise(scrubPlace * 0.3));
vec3 scrubLeaf = mix(vec3(0.05, 0.062, 0.022), vec3(0.115, 0.118, 0.045), scrubNoise(scrubPlace * 0.19 + 3.0));
vec3 scrubMean = mix(scrubDry, scrubLeaf, scrubCover * 0.68);
if (scrubClear > 0.0) {
  vec4 bush = scrubBushes(scrubPlace / ${COAST.scrub.metres.toFixed(1)}, scrubCover);
  float leafy = max(bush.z, 0.0), grain = 0.72 + 0.56 * scrubNoise(vMirage.xz * 2.7 + vMirage.y * 2.1);
  vec3 closeUp = mix(scrubDry * (1.0 - 0.55 * max(-bush.z, 0.0)), scrubLeaf * (0.8 + 0.7 * bush.w) * grain, leafy);
  diffuseColor.rgb = mix(scrubMean, closeUp, scrubClear);
  normal = normalize(normal + (viewMatrix * vec4(bush.x, 0.0, bush.y, 0.0)).xyz * leafy * scrubClear * ${COAST.scrub.lean.toFixed(2)});
} else diffuseColor.rgb = scrubMean;`;

const VINEYARD = `vec3 vineWay = normalize(cross(dFdx(vMirage), dFdy(vMirage)));
float vineWall = 1.0 - smoothstep(0.5, 0.82, abs(vineWay.y));
float vineGrey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)), vinePatch = scrubNoise(vMirage.xz * 0.35), vineFine = scrubNoise(vMirage.xz * 2.3 + vMirage.y * 3.1);
vec3 vineEarth = vec3(0.2, 0.142, 0.086) * (0.72 + 0.56 * vineFine);
vec3 vineTread = mix(diffuseColor.rgb, vineEarth, smoothstep(0.3, 0.66, vinePatch) * 0.8);
float vineStone = scrubNoise(vec2(vMirage.x + vMirage.z, vMirage.y * 2.6) * 1.9);
diffuseColor.rgb = mix(vineTread, vec3(0.27, 0.215, 0.15) * (0.55 + 0.75 * vineStone), vineWall);`;

export interface CoastView {
  readonly group: THREE.Group;
  readonly unshaded: THREE.Object3D[];
  update(station: number, visible: boolean): void;
}

function clip(from: number, to: number, spans: readonly (readonly [number, number])[], holes: readonly (readonly [number, number])[]): [number, number][] {
  let parts: [number, number][] = spans.map(([a, b]): [number, number] => [Math.max(a, from), Math.min(b, to)]).filter(([a, b]) => b > a);
  for (const [a, b] of holes) parts = parts.flatMap(([from, to]): [number, number][] => b <= from || a >= to ? [[from, to]] : [[from, a], [b, to]]).filter(([from, to]) => to - from > 1);
  return parts;
}

function cliffProfile(station: number): ProfilePoint[] {
  return COAST.cliffLaterals.map((lateral, k) => {
    const y = COAST.cliffHeights[k] ?? 0, rough = Math.min(1, k / 2);
    const crag = layeredNoise(station * 0.11, k * 0.83, 3), ledge = smoothNoise(station * 0.35, k * 2.1);
    return { lateral: lateral + (crag * 2.6 + ledge * 0.9) * rough, y: y + (crag - 0.5) * 3.4 * rough + (ledge - 0.5) * 0.7 * rough };
  });
}

const bankProfile = (station: number): ProfilePoint[] => COAST.bankLaterals.map((lateral, k) => ({
  lateral, y: (COAST.bankHeights[k] ?? 0) + (layeredNoise(station * 0.07, k * 0.9, 3) - 0.5) * 3 * Math.min(1, k),
}));

export function terraceEdge(station: number, step: number): ProfilePoint {
  const sway = (smoothNoise(station * 0.03, step * 0.6) - 0.5) * 2.6 + (smoothNoise(station * 0.16, step * 3.7) - 0.5) * 0.7, settled = Math.min(1, step / 3);
  return { lateral: 15.2 + step * COAST.terraceRun + sway, y: LAND.terraceTop + step * COAST.terraceRise + (smoothNoise(station * 0.05, step * 0.9) - 0.5) * 0.7 * settled };
}

const terraceProfile = (station: number): ProfilePoint[] => {
  const points: ProfilePoint[] = [{ lateral: 13.05, y: -0.3 }, { lateral: 13.05, y: LAND.terraceTop - 0.15 }, { lateral: 13.6, y: LAND.terraceTop }];
  for (let step = 0; step < COAST.terraceSteps; step++) {
    const { lateral, y } = terraceEdge(station, step);
    points.push({ lateral, y: y + 0.1 }, { lateral: lateral + 0.35, y: y + COAST.terraceRise * 0.94 });
  }
  return points;
};

function terrain(track: Track): THREE.BufferGeometry {
  const locate = coarseLocator(track), site = harbourSite(track), { gridMetres, gridHalf } = COAST, count = Math.round(gridHalf * 2 / gridMetres);
  const heights = new Float32Array((count + 1) ** 2), keep = new Uint8Array(heights.length), cuts = new Float32Array(heights.length), positions = new Float32Array(heights.length * 3), colours = new Float32Array(heights.length * 3), uvs = new Float32Array(heights.length * 2);
  for (let row = 0; row <= count; row++) for (let column = 0; column <= count; column++) {
    const i = row * (count + 1) + column, x = -gridHalf + column * gridMetres, z = -gridHalf + row * gridMetres, at = locate(x, z);
    const tucked = 6 * (1 - smoothstep(LAND.flankReach - 6, LAND.flankReach + 14, at.lateral));
    const y = Math.min((at.lateral < 0 ? LAND.seabed : hillHeight(at.lateral, at.station, x, z)) - (at.lateral > 0 ? tucked : 0), harbourLevel(site(x, z)));
    heights[i] = y;
    keep[i] = at.lateral > 24 && y > LAND.seabed + 0.5 ? 1 : 0;
    cuts[i] = at.lateral < COAST.nightCut && at.station > STATION.tunnelTo + 20 && at.station < STATION.funnelFrom + 40 ? 1 : 0;
    positions.set([x, y, z], i * 3);
    uvs.set([x, z], i * 2);
    const dry = layeredNoise(x * 0.018, z * 0.018), wood = smoothstep(0.5, 0.68, layeredNoise(x * 0.032 + 40, z * 0.032));
    const tone = 0.82 + 0.3 * smoothNoise(x * 0.21, z * 0.21);
    colours.set([lerp(lerp(0.92, 1.24, dry), 0.42, wood) * tone, lerp(lerp(0.98, 1.02, dry), 0.55, wood) * tone, lerp(lerp(0.7, 0.66, dry), 0.34, wood) * tone], i * 3);
  }
  const indices: number[] = [];
  for (let row = 0; row < count; row++) for (let column = 0; column < count; column++) {
    const a = row * (count + 1) + column, b = a + 1, c = a + count + 1, d = c + 1;
    if (keep[a] || keep[b] || keep[c] || keep[d]) indices.push(a, c, b, b, c, d);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geometry.setAttribute('aCut', new THREE.BufferAttribute(cuts, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function ridge(): THREE.BufferGeometry {
  const { from, to, turns, rings, height } = COAST.ridge, positions: number[] = [], uvs: number[] = [], colours: number[] = [], indices: number[] = [];
  for (let ring = 0; ring <= rings; ring++) for (let turn = 0; turn <= turns; turn++) {
    const angle = turn / turns * Math.PI * 2, share = ring / rings, radius = lerp(from, to, share), x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
    const folded = 1 - Math.abs(layeredNoise(x * 0.0042 + 7, z * 0.0042, 5) * 2 - 1), sea = smoothstep(0.55, 0.95, Math.sin(angle)) * (1 - smoothstep(0.3, 0.75, share));
    const y = lerp(LAND.seaLevel - 8 + folded * folded * height * smoothstep(0, 0.62, share) + share * 40, LAND.seabed, sea);
    positions.push(x, y, z);
    uvs.push(x, z);
    const tone = 0.72 + 0.42 * layeredNoise(x * 0.02, z * 0.02);
    colours.push(tone * 1.05, tone, tone * 0.82);
  }
  for (let ring = 0; ring < rings; ring++) for (let turn = 0; turn < turns; turn++) {
    const a = ring * (turns + 1) + turn, b = a + 1, c = a + turns + 1, d = c + 1;
    indices.push(a, b, c, b, d, c);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function turnedOut(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  for (const attribute of Object.values(geometry.attributes)) {
    const held = Array.from({ length: attribute.itemSize }, () => 0);
    for (let i = 0; i < attribute.count; i += 3) {
      held.forEach((_, k) => { held[k] = attribute.getComponent(i + 1, k); });
      held.forEach((_, k) => attribute.setComponent(i + 1, k, attribute.getComponent(i + 2, k)));
      held.forEach((value, k) => attribute.setComponent(i + 2, k, value));
    }
  }
  return geometry;
}

export function headwall(track: Track, station: number, facing: number): THREE.BufferGeometry {
  const outline = new THREE.Shape(), laterals = COAST.headland.filter((lateral) => lateral <= 40);
  outline.moveTo(laterals[0] ?? 0, -4);
  for (const lateral of laterals) outline.lineTo(lateral, headlandHeight(lateral, station) + 0.2);
  outline.lineTo(laterals[laterals.length - 1] ?? 0, -27);
  outline.lineTo(-16, -27);
  outline.lineTo(-16, -4);
  const mouth = new THREE.Path();
  tunnelProfile(0.1).forEach((point, i) => i === 0 ? mouth.moveTo(point.lateral, -1) : mouth.lineTo(point.lateral, Math.max(-1, point.y)));
  outline.holes.push(mouth);
  const face = new THREE.ExtrudeGeometry(outline, { depth: 1.3, bevelEnabled: false });
  const at = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
  const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(at.nx, 0, at.nz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(at.tx * facing, 0, at.tz * facing)).setPosition(at.x, 0, at.z);
  return basis.determinant() < 0 ? turnedOut(face.applyMatrix4(basis)) : face.applyMatrix4(basis);
}

function strip(track: Track, from: number, to: number, lateral: number, low: number, high: number, atlas: readonly [number, number]): THREE.BufferGeometry {
  const geometry = extrude(track, from, to, 2, [{ lateral, y: low }, { lateral, y: high }]), uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, clamp((uv.getY(i) - from) / (to - from), 0, 1), i % 2 === 0 ? atlas[0] : atlas[1]);
  return geometry;
}

export function buildCoast(track: Track, shared: MirageUniforms): CoastView {
  const group = new THREE.Group(), unshaded: THREE.Object3D[] = [];
  const near = { world: 'day', near: true } as const, day: THREE.Mesh[] = [];
  const add = (geometry: THREE.BufferGeometry, key: string, material: THREE.Material, shadow = true): THREE.Mesh => {
    const mesh = takesLight(new THREE.Mesh(geometry, material), { key });
    mesh.castShadow = mesh.receiveShadow = shadow;
    mesh.layers.set(UNREFLECTED_LAYER);
    mesh.layers.enable(WATER_LAYER);
    group.add(mesh);
    unshaded.push(mesh);
    return mesh;
  };
  const rock = (tint: Tint, key: string, options: FinishOptions): THREE.MeshStandardMaterial => finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('rock', 1 / 9), color: shade(tint), roughness: 1, normalScale: new THREE.Vector2(1.5, 1.5), side: THREE.DoubleSide }), shared, key, { ...options, baked: true });

  const cliffs = clip(-1e9, 1e9, DAY_SPANS, [[track.length + LAND.terracesFrom, track.length + LAND.terracesTo], [STATION.shoreFrom, COAST.harbourUntil]]);
  const bright = cliffs.filter(([, to]) => to > STATION.shoreFrom), dusky = cliffs.filter(([, to]) => to <= STATION.shoreFrom);
  add(mergeGeometries(bright.map(([from, to]) => extrude(track, from, to, 1.7, cliffProfile))), 'cliff', rock(COAST.ochre, 'cliff', { fragment: ROCK }));
  day.push(add(mergeGeometries(dusky.map(([from, to]) => extrude(track, from, to, 1.7, cliffProfile))), 'cliff-dusk', rock(COAST.darkRock, 'cliff-dusk', { ...near, fragment: ROCK })));

  const bank = (spans: readonly (readonly [number, number])[], key: string, options: FinishOptions): THREE.Mesh => add(mergeGeometries(spans.map(([from, to]) => extrude(track, from, to, 4, bankProfile))), key, finish(new THREE.MeshStandardMaterial({ ...matte('grass', 1 / 7), color: shade(COAST.hillTint), roughness: 1, side: THREE.DoubleSide }), shared, key, { ...options, baked: true, declare: SCRUB_PARS, fragment: scrub(0.8) }));
  bank(bright, 'bank', {});
  day.push(bank(dusky, 'bank-dusk', near));

  add(extrude(track, LAND.terracesFrom - 1, LAND.terracesTo + 1, 2.5, terraceProfile), 'terraces',
    finish(new THREE.MeshStandardMaterial({ ...matte('grass', 1 / 5), color: shade(COAST.terraceTint), roughness: 1, side: THREE.DoubleSide }), shared, 'terraces', { baked: true, declare: SCRUB_PARS, fragment: VINEYARD }));
  const wall = add(extrude(track, LAND.terracesFrom - 1, LAND.terracesTo + 1, 3, [{ lateral: 12.96, y: -0.3 }, { lateral: 12.92, y: LAND.terraceTop }, { lateral: 13.02, y: LAND.terraceTop + 0.22 }, { lateral: 13.6, y: LAND.terraceTop + 0.24 }, { lateral: 13.62, y: LAND.terraceTop - 0.2 }]), 'plaster',
    finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('stucco', 1 / 4), color: shade(COAST.plaster), roughness: 1, side: THREE.DoubleSide }), shared, 'plaster', { baked: true }));
  wall.castShadow = true;
  const paintings: THREE.BufferGeometry[] = [];
  let next = LAND.terracesFrom + 3;
  MURALS.forEach((mural, i) => {
    paintings.push(strip(track, next, next + mural.metres, 12.88, 0.42, LAND.terraceTop - 0.22, [1 - (i + 1) / MURALS.length, 1 - i / MURALS.length]));
    next += mural.metres + 1.2;
  });
  add(mergeGeometries(paintings), 'murals', finish(new THREE.MeshStandardMaterial({ map: muralTexture(), normalMap: surfaceMaps('stucco', 1).normalMap, roughness: 0.95, side: THREE.DoubleSide }), shared, 'murals', { baked: true }));

  const shore = (spans: readonly (readonly [number, number])[]): THREE.BufferGeometry => mergeGeometries(spans.map(([from, to]) => extrude(track, from, to, 2.4, (station) => COAST.shoreLaterals.map((lateral, k) => {
    const crag = layeredNoise(station * 0.13 + 9, k * 1.3, 3) * Math.min(1, k / 2);
    return { lateral: lateral - crag * 3.4, y: (COAST.shoreHeights[k] ?? 0) + (crag - 0.4) * 2 };
  }))));
  add(shore(DAY_SPANS.slice(0, 1)), 'shore', rock(COAST.stone, 'shore', { fragment: ROCK }));
  day.push(add(shore(DAY_SPANS.slice(1)), 'shore-dusk', rock(COAST.stone, 'shore-dusk', { ...near, fragment: ROCK })));

  const verge = new THREE.Mesh(mergeGeometries(bright.concat([[track.length + LAND.terracesFrom - 1, track.length + LAND.terracesTo + 1]]).map(([from, to]) => extrude(track, from, to, 2, [{ lateral: COAST.verge.from, y: COAST.verge.lift }, { lateral: 12.1, y: COAST.verge.lift + 0.02 }, { lateral: 13.3, y: 0.16 }]))),
    finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('road_shoulder', 1 / 2.4), color: shade(COAST.verge.tint), roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), shared, 'verge', { baked: true, declare: SCRUB_PARS, fragment: `float vergeEdge = vMapUv.x * 2.4;
if (vergeEdge < 0.1 + scrubNoise(vMirage.xz * 0.9) * 0.55 + scrubNoise(vMirage.xz * 5.0) * 0.3) discard;` }));
  takesLight(verge, { key: 'verge' });
  verge.receiveShadow = true;
  verge.layers.set(UNREFLECTED_LAYER);
  group.add(verge);
  unshaded.push(verge);

  const hill = add(terrain(track), 'hill', finish(new THREE.MeshStandardMaterial({ ...matte('grass', 1 / 26), color: shade(COAST.hillTint), vertexColors: true, roughness: 1 }), shared, 'hill', { world: 'both', baked: true, declare: SCRUB_PARS, fragment: scrub(COAST.scrub.cover) }));
  hill.castShadow = false;
  const cape = add(extrude(track, STATION.tunnelFrom, STATION.tunnelTo, 5, (station) => COAST.headland.map((lateral) => ({ lateral, y: headlandHeight(lateral, station) }))), 'cape',
    finish(new THREE.MeshStandardMaterial({ ...matte('grass', 1 / 14), color: shade(COAST.hillTint), roughness: 1, side: THREE.DoubleSide }), shared, 'cape', { baked: true, declare: SCRUB_PARS, fragment: scrub(0.7) }));
  cape.castShadow = true;
  add(mergeGeometries([headwall(track, STATION.tunnelFrom, 1), headwall(track, STATION.tunnelTo, -1)]), 'headwall', finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1 / 5), color: shade(COAST.plaster), roughness: 1 }), shared, 'headwall', { baked: true }));
  add(ridge(), 'ridge', finish(new THREE.MeshStandardMaterial({ ...matte('hill_rock', 1 / 90), color: shade(COAST.ridgeTint), vertexColors: true, roughness: 1 }), shared, 'ridge', { baked: true }), false);

  const { parapet } = COAST, random = seededRandom(19), blocks: Tile[] = [];
  for (const [from, to] of DAY_SPANS) for (let station = from; station < to; station += parapet.metres) {
    if (random() < 0.035) continue;
    const tall = parapet.height + (random() - 0.5) * 0.07;
    blocks.push(tileAt(track, { station: station + parapet.metres / 2, lateral: parapet.lateral, y: tall / 2, size: [parapet.thickness, tall, parapet.metres * 1.012 - 0.03], seed: random(), delay: random() * parapet.jitter, place: [station * 0.37, station, 1, parapet.metres] }));
  }
  const wallStone = finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('stucco', 1 / 3), color: shade(COAST.stone), roughness: 1 }), shared, 'parapet', { plates: true, baked: true });
  const fence = createTileField(blocks, [wallStone, wallStone, wallStone], 'fold');
  takesLight(fence.mesh, { key: 'parapet', faces: WALL_FACES });
  fence.mesh.layers.set(UNREFLECTED_LAYER);
  fence.mesh.layers.enable(WATER_LAYER);
  fence.mesh.castShadow = fence.mesh.receiveShadow = true;
  group.add(fence.mesh);

  const boards: Tile[] = [];
  for (let station: number = STATION.chevronsFrom; station < STATION.chevronsTo; station += 13) boards.push(tileAt(track, { station, lateral: 12.55, y: 1.5, size: [2.1, 0.95, 0.06], turn: Math.PI + 0.62 }));
  const chevrons = createTileField(boards, finish(new THREE.MeshStandardMaterial({ map: chevronTexture(), roughness: 0.55 }), shared, 'chevrons', { baked: true }), 'grow', new THREE.BoxGeometry(1, 1, 1));
  takesLight(chevrons.mesh, { key: 'chevrons', faces: SIDE_FACES });
  chevrons.update(() => 1);
  chevrons.mesh.castShadow = true;
  chevrons.mesh.layers.set(UNREFLECTED_LAYER);
  group.add(chevrons.mesh);

  return {
    group, unshaded,
    update(station, visible) {
      for (const mesh of day) mesh.visible = visible;
      fence.mesh.visible = visible;
      if (visible) fence.update((tile) => nightPhase(station, tile.station, tile.delay));
    },
  };
}
