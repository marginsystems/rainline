import * as THREE from 'three';
import { clamp } from '../../../sim/math.ts';
import { roadLift } from '../../../sim/mirage/course.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { DETAIL, PROBE } from '../../render/vehicle-probe.ts';
import { fadedDepth } from './crossfade.ts';
import { ROCK_ROW, type Dress } from './dress.ts';
import type { Facing } from './facing.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';
import { createHerds, createSpots, measure, patchesOf, shellOf, type HerdPlan } from './herd.ts';
import type { Horizon } from './horizon.ts';
import { loadKit, type Kit } from './kit.ts';
import { GROUND_PARS, MASS, plainTexture, type LandAssets } from './land.ts';

export const ROCKS = {
  folder: 'mirage/rocks',
  levels: [{ name: 'near', from: 0, until: 22, step: 1.5 }, { name: 'mid', from: 22, until: 75, step: 3 }, { name: 'far', from: 75, until: 0, step: 6 }],
  mirrored: { until: 70, step: 3 },
  tints: { long: [0.94, 0.94, 0.95], round: [0.92, 0.92, 0.95], layer: [0.76, 0.76, 0.84], ledge: [0.7, 0.71, 0.84] },
  middle: { long: 0.1, round: 0.092, layer: 0.12, ledge: 0.135 },
  stacked: { long: 0, round: 0.42, layer: 0.2, ledge: 0 },
  crest: { long: 6.15, round: 9, layer: 9, ledge: 9 },
  crestSunk: { share: 0.8, sway: 0.42, wave: 1.9 },
  cut: { from: 654, to: 1332 },
  relief: 1.15,
} as const;

export const SEAT = { beside: [12, 21], face: 13.1, lean: 0.62, from: -0.75, into: 0.55, most: 2.6, foot: -0.5, low: 1.5, loose: 0.45, turned: 0.8, middle: -2 } as const;

export const ROCK_SKIN = {
  greyed: 0.62,
  grey: [1.04, 0.99, 0.94],
  tone: { least: 0.92, most: 1.03 },
  mass: { dark: 0.66, light: 0.98 },
  foot: { dark: 0.78, metres: 3.4, uneven: 1.6 },
  crust: { metres: 2.7, climb: [0.31, 0.23], away: 9, own: 0.7, mottle: 2.4, from: 0.6, to: 0.84, tint: [0.56, 0.56, 0.58], share: 0.62 },
  beds: { cool: [0.94, 1, 1.07], rust: [1.09, 0.98, 0.87], tall: 2.3, sway: [0.45, 1.1], spread: 19, share: 0.28, own: 0.22, wide: 0.7, less: 0.12 },
  grain: { from: 0.35, to: 1.7, dark: 0.88, light: 1.1 },
  crack: { from: 0.1, to: 0.5, bent: [0.16, 0.6], bentShare: 0.3, tint: [0.78, 0.72, 0.66], least: 0.68 },
  streak: { wide: 8, tall: 70, from: 0.08, to: 0.1, dark: 0.66, side: [0.35, 0.75] },
  dust: { grassMetres: 5, soilMetres: 3, tint: [0.86, 0.92, 1.1], share: 0.78, metres: 1.3, rough: 2.2, less: 0.36 },
  ledge: { from: 0.42, to: 0.86, rough: 2.4, middle: 0.122, share: 0.5 },
  lichen: { from: 0.132, to: 0.17, tint: [0.135, 0.13, 0.095], share: 0.34 },
  fill: { sky: [0.29, 0.304, 0.33], ground: [0.21, 0.166, 0.124], foot: 0.5, footMetres: 1.15 },
  shade: { most: 0.86 },
  late: 1.28,
  bounce: { colour: [0.72, 0.61, 0.5], open: 0.14, turned: 1, deep: 0.9, facing: [-0.1, 0.5], lit: 0.32, least: 0.02, dusk: 0.5 },
} as const;

type RockSet = keyof typeof ROCKS.tints;
const isSet = (name: string): name is RockSet => name in ROCKS.tints;

export interface RockAssets {
  readonly kit: Kit;
  readonly sheets: ReadonlyMap<RockSet, { readonly map: THREE.Texture; readonly normalMap: THREE.Texture }>;
}

export async function loadRocks(): Promise<RockAssets> {
  const names = Object.keys(ROCKS.tints).filter(isSet);
  const [kit, ...sheets] = await Promise.all([loadKit(`${ROCKS.folder}/rocks.bin`), ...names.map(async (name) => {
    const [map, normalMap] = await Promise.all([plainTexture(`${ROCKS.folder}/${name}-colour.webp`, true, true), plainTexture(`${ROCKS.folder}/${name}-normal.webp`, false, true)]);
    return [name, { map, normalMap }] as const;
  })]);
  return { kit, sheets: new Map(sheets) };
}

export type Standing = 'wall' | 'loose' | 'leaning' | 'free';

export interface Seated {
  readonly back: number;
  readonly down: number;
}

const STILL: Seated = { back: 0, down: 0 };

export function standingOf(set: string, lateral: number, foot: number, scale: number): Standing {
  const { beside, from, low, loose } = SEAT;
  if (lateral < beside[0] || lateral > beside[1]) return 'free';
  if (set === 'long' && foot < from + 0.01) return 'wall';
  return foot < low && scale < loose ? 'loose' : 'leaning';
}

export function seatOf(standing: Standing, lateral: number, foot: number): Seated {
  const { face, lean, from, into, most, low } = SEAT;
  if (standing !== 'leaning') return STILL;
  const down = foot < low ? Math.max(0, foot - SEAT.foot) : 0;
  return { back: clamp(face + lean * (foot - down - from) + into - lateral, 0, most), down };
}

const wrapped = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

export function facedToRoad(yaw: number, wall: number): number {
  const off = wrapped(yaw - wall);
  return clamp(off, -SEAT.turned, SEAT.turned) - off;
}

export const SEAT_GLSL = {
  declare: 'attribute vec4 aStand;\nattribute float aSpin;\nuniform float uStoneLean;\nuniform float uStoneCrest;',
  body: `mat2 stoneSpin = mat2(cos(aSpin), -sin(aSpin), sin(aSpin), cos(aSpin));
transformed.yz -= vec2(aStand.z + ${n(ROCKS.crestSunk.share)} * max(position.y - uStoneCrest - ${n(ROCKS.crestSunk.sway)} * sin(position.x * ${n(ROCKS.crestSunk.wave)}), 0.0), aStand.w + uStoneLean * position.y);
transformed.xz = stoneSpin * (transformed.xz - vec2(0.0, ${n(SEAT.middle)})) + vec2(0.0, ${n(SEAT.middle)});`,
} as const;

const { beds, bounce, crack, crust, dust, fill, foot, grain, ledge, lichen, mass, shade, streak, tone } = ROCK_SKIN;

export const ROCK_VERTEX = {
  declare: `${SEAT_GLSL.declare}\nvarying vec4 vStand;`,
  body: `${SEAT_GLSL.body}
#ifdef USE_INSTANCING
  mat3 stoneTurn = mat3(instanceMatrix);
  vec3 stoneSize = vec3(dot(stoneTurn[0], stoneTurn[0]), dot(stoneTurn[1], stoneTurn[1]), dot(stoneTurn[2], stoneTurn[2]));
  vec2 stoneFlat = stoneSpin * objectNormal.xz;
  transformedNormal = normalMatrix * (stoneTurn * (vec3(stoneFlat.x, objectNormal.y + uStoneLean * objectNormal.z, stoneFlat.y) / stoneSize));
  vNormal = normalize(transformedNormal);
  vMirage = (modelMatrix * (instanceMatrix * vec4(transformed, 1.0))).xyz;
  vStand = vec4(aStand.xy, position.xy * sqrt(stoneSize.xy));
#endif`,
} as const;

export const ROCK_FRAGMENT = `float stoneRaw = groundLuma(diffuseColor.rgb), stoneShare = stoneRaw / max(uStoneTint.w, 0.001), stoneOdd = vStand.y;
vec3 stoneFace = inverseTransformDirection(normal, viewMatrix), stoneForm = inverseTransformDirection(nonPerturbedNormal, viewMatrix);
float stoneMottle = groundLuma(texture2D(tGrass, (vMirage.xz + vMirage.y) / ${n(dust.grassMetres)}).rgb);
float stoneOld = texture2D(tSoil, vec2(vStand.z / ${n(streak.wide)} + stoneOdd * 7.0, vStand.w / ${n(streak.tall)})).g;
float stoneBent = 1.0 - dot(normal, nonPerturbedNormal), stoneMass = massTone(vMirage);
float stoneGap = max(1.0 - smoothstep(${n(crack.from)}, ${n(crack.to)}, stoneShare), smoothstep(${n(crack.bent[0])}, ${n(crack.bent[1])}, stoneBent) * ${n(crack.bentShare)});
float stoneBed = 0.5 + 0.5 * sin(vStand.w * ${n(beds.tall)} + sin(vStand.z * ${n(beds.sway[0])}) * ${n(beds.sway[1])} + stoneOdd * ${n(beds.spread)});
vec3 stoneHue = mix(${v(beds.cool)}, ${v(beds.rust)}, clamp(stoneBed * ${n(beds.share)} + fract(stoneOdd * 7.3) * ${n(beds.own)} + stoneMass * ${n(beds.wide)} - ${n(beds.less)}, 0.0, 1.0));
diffuseColor.rgb = mix(diffuseColor.rgb, stoneRaw * ${v(ROCK_SKIN.grey)}, ${n(ROCK_SKIN.greyed)}) * uStoneTint.rgb * stoneHue * (max(stoneShare, ${n(crack.least)}) / max(stoneShare, ${n(crack.least / 8)}));
diffuseColor.rgb *= mix(${n(tone.least)}, ${n(tone.most)}, stoneOdd) * mix(${n(mass.dark)}, ${n(mass.light)}, stoneMass) * mix(${n(grain.dark)}, ${n(grain.light)}, smoothstep(${n(grain.from)}, ${n(grain.to)}, stoneShare));
float stoneCrust = massNoise(vMirage.xz / ${n(crust.metres)} + vMirage.y * ${v(crust.climb)} + ${n(crust.away)}) * ${n(crust.own)} + stoneMottle * ${n(crust.mottle)};
diffuseColor.rgb *= mix(vec3(1.0), ${v(crust.tint)}, smoothstep(${n(crust.from)}, ${n(crust.to)}, stoneCrust) * ${n(crust.share)});
float stoneSide = 1.0 - smoothstep(${n(streak.side[0])}, ${n(streak.side[1])}, stoneForm.y);
diffuseColor.rgb *= mix(1.0, ${n(streak.dark)}, (1.0 - smoothstep(${n(streak.from)}, ${n(streak.to)}, stoneOld)) * stoneSide);
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(lichen.tint)}, smoothstep(${n(lichen.from)}, ${n(lichen.to)}, stoneMottle) * (1.0 - stoneGap) * ${n(lichen.share)});
float stoneHigh = vMirage.y - vStand.x, stoneDust = 1.0 - smoothstep(0.0, ${n(dust.metres)}, stoneHigh + stoneMottle * ${n(dust.rough)} - ${n(dust.less)});
stoneDust = max(stoneDust * ${n(dust.share)}, smoothstep(${n(ledge.from)}, ${n(ledge.to)}, mix(stoneForm.y, stoneFace.y, 0.5) + (stoneMottle - ${n(ledge.middle)}) * ${n(ledge.rough)}) * ${n(ledge.share)});
diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(tSoil, vMirage.xz / ${n(dust.soilMetres)}).rgb * ${v(dust.tint)}, stoneDust);
diffuseColor.rgb *= mix(vec3(1.0), ${v(crack.tint)}, stoneGap) * mix(${n(foot.dark)}, 1.0, smoothstep(0.0, ${n(foot.metres)}, stoneHigh + stoneMass * ${n(foot.uneven)}));
diffuseColor.rgb *= mix(1.0, ${n(ROCK_SKIN.late)}, max(uTurn, uDusk));
stoneDeep = stoneGap;
float stoneSeen = mix(${n(fill.foot)}, 1.0, smoothstep(0.0, ${n(fill.footMetres)}, stoneHigh + stoneMottle));
totalEmissiveRadiance += diffuseColor.rgb * mix(${v(fill.ground)}, ${v(fill.sky)}, 0.5 + 0.5 * stoneFace.y) * stoneSeen * (1.0 - uTurn) * (1.0 - uDusk);`;

export const ROCK_LIT = `float stoneOpen = mix(1.0 - ${n(shade.most)} * massShade(vMirage, length(vViewPosition) * ${n(MASS.thrown.print)}), 1.0, uTurn);
reflectedLight.directDiffuse *= stoneOpen;
reflectedLight.directSpecular *= stoneOpen;
#if defined( RE_IndirectDiffuse )
  float stoneSunny = groundLuma(reflectedLight.directDiffuse) / max(groundLuma(diffuseColor.rgb), ${n(bounce.least)});
  float stoneTurned = 1.0 - smoothstep(${n(bounce.facing[0])}, ${n(bounce.facing[1])}, dot(inverseTransformDirection(nonPerturbedNormal, viewMatrix), uSunWay));
  irradiance += ${v(bounce.colour)} * (1.0 - smoothstep(0.0, ${n(bounce.lit)}, stoneSunny)) * (${n(bounce.open)} + ${n(bounce.turned)} * stoneTurned + ${n(bounce.deep)} * stoneDeep) * (1.0 - uTurn) * mix(1.0, ${n(bounce.dusk)}, uDusk);
#endif`;

export interface RockView {
  readonly group: THREE.Group;
  update(at: Facing): void;
}

export function buildRocks(assets: RockAssets, land: LandAssets, dress: Dress, shared: MirageUniforms, horizon: Horizon | null = null): RockView {
  const group = new THREE.Group(), wide = Object.keys(ROCK_ROW).length, { rocks, note } = dress, count = rocks.length / wide, read = (row: number, field: keyof typeof ROCK_ROW): number => rocks[row * wide + ROCK_ROW[field]] ?? 0;
  const place = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), euler = new THREE.Euler();
  const spots = createSpots(count, (row, into) => {
    const scale = read(row, 'scale');
    into.compose(place.set(read(row, 'x'), read(row, 'y'), read(row, 'z')), turn.setFromEuler(euler.set(read(row, 'pitch'), read(row, 'yaw'), 0, 'YXZ')), size.set(scale, scale * read(row, 'tall'), scale));
  });
  const stand = new Float32Array(count * 4), spin = new Float32Array(count), moved = new Float32Array(count), byPiece = note.rocks.map((): number[] => []), walls: [station: number, yaw: number][] = [];
  const setOf = (row: number): string => (note.rocks[read(row, 'piece')] ?? '').split('-')[0] ?? '', standings = Array.from({ length: count }, (_, row) => standingOf(setOf(row), read(row, 'wide'), read(row, 'y') - roadLift(read(row, 'station')), read(row, 'scale')));
  standings.forEach((standing, row) => { if (standing === 'wall') walls.push([read(row, 'station'), read(row, 'yaw')]); });
  standings.forEach((standing, row) => {
    const station = read(row, 'station'), scale = Math.max(read(row, 'scale'), 0.01), foot = read(row, 'y'), lift = roadLift(station), { back, down } = seatOf(standing, read(row, 'wide'), foot - lift);
    spots.cut[row] = station > ROCKS.cut.from && station < ROCKS.cut.to ? 1 : 0;
    stand.set([standing === 'free' || foot - lift > SEAT.low ? foot - SEAT.from : lift, read(row, 'seed'), down / Math.max(scale * read(row, 'tall'), 0.01), back / scale], row * 4);
    if (standing === 'loose' && walls.length > 0) spin[row] = facedToRoad(read(row, 'yaw'), walls.reduce((near, wall) => Math.abs(wall[0] - station) < Math.abs(near[0] - station) ? wall : near)[1]);
    moved[row] = back + down + Math.abs(Math.sin((spin[row] ?? 0) / 2)) * scale * -SEAT.middle * 2;
    byPiece[read(row, 'piece')]?.push(row);
  });
  const materials = new Map([...assets.sheets].map(([name, maps]) => [name, finish(new THREE.MeshStandardMaterial({ ...maps, roughness: 0.94, normalScale: new THREE.Vector2(ROCKS.relief, ROCKS.relief) }), shared, `rock-${name}`, {
    family: 'strewn',
    probes: true,
    world: 'both',
    fade: 'detail',
    uniforms: { ...land.ground, uStoneTint: { value: new THREE.Vector4(...ROCKS.tints[name], ROCKS.middle[name]) }, uStoneLean: { value: ROCKS.stacked[name] }, uStoneCrest: { value: ROCKS.crest[name] } },
    vertex: ROCK_VERTEX,
    declare: `varying vec4 vStand; uniform vec4 uStoneTint;\nfloat stoneDeep = 0.0;\n${GROUND_PARS}`,
    fragment: ROCK_FRAGMENT,
    lit: ROCK_LIT,
  })] as const));
  const depths = new Map([...materials].map(([name, material]) => [name, fadedDepth(material, shared, { fade: 'detail', world: 'both', ...SEAT_GLSL, uniforms: { uStoneLean: { value: ROCKS.stacked[name] }, uStoneCrest: { value: ROCKS.crest[name] } } })] as const)), herds = createHerds(shared, 'detail', horizon);
  note.rocks.forEach((name, piece) => {
    const rows = byPiece[piece] ?? [], set = name.split('-')[0] ?? '', material = isSet(set) ? materials.get(set) : undefined, depth = isSet(set) ? depths.get(set) : undefined;
    if (!material || rows.length === 0) return;
    const shape = (level: string): THREE.BufferGeometry | undefined => assets.kit.get(`${name}-${level}`)?.[0]?.geometry, far = shape('far');
    measure(spots, rows, ROCKS.levels.flatMap(({ name: level }) => shape(level) ?? []));
    for (const row of rows) spots.room[row] = (spots.room[row] ?? 0) + (moved[row] ?? 0) + (spots.tall[row] ?? 0) * (isSet(set) ? ROCKS.stacked[set] : 0);
    const common = { name: 'rocks', spots, patches: patchesOf(spots, rows), kept: [{ name: 'aStand', wide: 4, from: stand }, { name: 'aSpin', wide: 1, from: spin }] }, show = (plan: HerdPlan, layer: number): THREE.InstancedMesh[] => herds.add(plan).map((mesh) => {
      mesh.receiveShadow = true;
      mesh.userData[DETAIL] = true;
      mesh.layers.set(layer);
      if (plan.mirrored) mesh.layers.enable(WATER_LAYER);
      group.add(mesh);
      return mesh;
    });
    for (const { name: level, from, until, step } of ROCKS.levels) {
      const geometry = shape(level);
      if (geometry) show({ ...common, parts: [{ geometry, material, depth }], inner: from, outer: until, step, casts: true, mirrored: until === 0 }, UNREFLECTED_LAYER);
    }
    if (far) show({ ...common, parts: [{ geometry: shellOf(far), material }], outer: -ROCKS.mirrored.until, step: ROCKS.mirrored.step }, PROBE.layer);
  });
  return { group, update: herds.update };
}
