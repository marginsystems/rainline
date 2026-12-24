import * as THREE from 'three';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { DETAIL, PROBE } from '../../render/vehicle-probe.ts';
import { DAY_FILL_GLSL } from './day-fill.ts';
import { fadedDepth } from './crossfade.ts';
import { ROCK_ROW, type Dress } from './dress.ts';
import type { Facing } from './facing.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { createHerds, createSpots, measure, patchesOf, shellOf, type HerdPlan } from './herd.ts';
import type { Horizon } from './horizon.ts';
import { loadKit, type Kit } from './kit.ts';
import { GROUND_PARS, plainTexture, type LandAssets } from './land.ts';

export const ROCKS = {
  folder: 'mirage/rocks',
  levels: [{ name: 'near', from: 0, until: 22, step: 1.5 }, { name: 'mid', from: 22, until: 75, step: 3 }, { name: 'far', from: 75, until: 0, step: 6 }],
  mirrored: { until: 70, step: 3 },
  tints: { long: [1.01, 0.95, 0.9], round: [1.01, 0.94, 0.87], layer: [0.98, 0.92, 0.87], ledge: [0.95, 0.91, 0.86] },
  warm: [1.03, 0.95, 0.85],
  greyed: 0.72,
  dust: { metres: 0.9, tint: [1.4, 1.24, 1.04], share: 0.7 },
  cut: { from: 654, to: 1332 },
  relief: 1.8,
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

export interface RockView {
  readonly group: THREE.Group;
  update(at: Facing): void;
}

const triple = (value: readonly number[]): string => `vec3(${value.map((n) => n.toFixed(3)).join(', ')})`;

export function buildRocks(assets: RockAssets, land: LandAssets, dress: Dress, shared: MirageUniforms, horizon: Horizon | null = null): RockView {
  const group = new THREE.Group(), wide = Object.keys(ROCK_ROW).length, { rocks, note } = dress, count = rocks.length / wide, read = (row: number, field: keyof typeof ROCK_ROW): number => rocks[row * wide + ROCK_ROW[field]] ?? 0;
  const place = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), euler = new THREE.Euler();
  const spots = createSpots(count, (row, into) => {
    const scale = read(row, 'scale');
    into.compose(place.set(read(row, 'x'), read(row, 'y'), read(row, 'z')), turn.setFromEuler(euler.set(read(row, 'pitch'), read(row, 'yaw'), 0, 'YXZ')), size.set(scale, scale * read(row, 'tall'), scale));
  });
  const stand = new Float32Array(count * 2), byPiece = note.rocks.map((): number[] => []);
  for (let row = 0; row < count; row++) {
    const station = read(row, 'station');
    spots.cut[row] = station > ROCKS.cut.from && station < ROCKS.cut.to ? 1 : 0;
    stand.set([read(row, 'y') + 0.75, read(row, 'seed')], row * 2);
    byPiece[read(row, 'piece')]?.push(row);
  }
  const materials = new Map([...assets.sheets].map(([name, maps]) => [name, finish(new THREE.MeshStandardMaterial({ ...maps, roughness: 0.94, normalScale: new THREE.Vector2(ROCKS.relief, ROCKS.relief) }), shared, `rock-${name}`, {
    probes: true,
    world: 'both',
    fade: 'detail',
    uniforms: { ...land.ground, uStoneTint: { value: new THREE.Vector3(...ROCKS.tints[name]) } },
    vertex: { declare: 'attribute vec2 aStand;\nvarying vec2 vStand;', body: 'vStand = aStand;' },
    declare: `varying vec2 vStand; uniform vec3 uStoneTint;\n${GROUND_PARS}`,
    fragment: `float stoneLight = groundLuma(diffuseColor.rgb);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(stoneLight) * ${triple(ROCKS.warm)}, ${ROCKS.greyed}) * uStoneTint * (0.88 + 0.24 * vStand.y);
float dustUp = vMirage.y - vStand.x + groundLuma(texture2D(tGrass, (vMirage.xz + vMirage.y) / 5.0).rgb) * 1.6 - 0.3;
diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(tSoil, vMirage.xz / 3.0).rgb * ${triple(ROCKS.dust.tint)}, (1.0 - smoothstep(0.0, ${ROCKS.dust.metres}, dustUp)) * ${ROCKS.dust.share});
${DAY_FILL_GLSL}`,
  })] as const));
  const depths = new Map([...materials].map(([name, material]) => [name, fadedDepth(material, shared, { fade: 'detail', world: 'both' })] as const)), herds = createHerds(shared, 'detail', horizon);
  note.rocks.forEach((name, piece) => {
    const rows = byPiece[piece] ?? [], set = name.split('-')[0] ?? '', material = isSet(set) ? materials.get(set) : undefined, depth = isSet(set) ? depths.get(set) : undefined;
    if (!material || rows.length === 0) return;
    const shape = (level: string): THREE.BufferGeometry | undefined => assets.kit.get(`${name}-${level}`)?.[0]?.geometry, far = shape('far');
    measure(spots, rows, ROCKS.levels.flatMap(({ name: level }) => shape(level) ?? []));
    const common = { name: 'rocks', spots, patches: patchesOf(spots, rows), kept: [{ name: 'aStand', wide: 2, from: stand }] }, show = (plan: HerdPlan, layer: number): THREE.InstancedMesh[] => herds.add(plan).map((mesh) => {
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
