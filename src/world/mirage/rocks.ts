import * as THREE from 'three';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { DETAIL, PROBE } from '../../render/vehicle-probe.ts';
import { DAY_FILL_GLSL } from './day-fill.ts';
import { ROCK_ROW, type Dress } from './dress.ts';
import { apart, createStepper, unseen, type Facing } from './facing.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { loadKit, type Kit } from './kit.ts';
import { GROUND_PARS, plainTexture, type LandAssets } from './land.ts';

export const ROCKS = {
  folder: 'mirage/rocks',
  levels: ['near', 'mid', 'far'],
  until: [22, 75],
  room: 9,
  mirrored: 70,
  restep: 5,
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

export function buildRocks(assets: RockAssets, land: LandAssets, dress: Dress, shared: MirageUniforms): RockView {
  const group = new THREE.Group(), wide = Object.keys(ROCK_ROW).length, { rocks, note } = dress, count = rocks.length / wide, read = (row: number, field: keyof typeof ROCK_ROW): number => rocks[row * wide + ROCK_ROW[field]] ?? 0;
  const matrices = Array.from({ length: count }, (_, row) => new THREE.Matrix4().compose(
    new THREE.Vector3(read(row, 'x'), read(row, 'y'), read(row, 'z')),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(read(row, 'pitch'), read(row, 'yaw'), 0, 'YXZ')),
    new THREE.Vector3(read(row, 'scale'), read(row, 'scale') * read(row, 'tall'), read(row, 'scale')),
  ));
  const materials = new Map([...assets.sheets].map(([name, maps]) => [name, finish(new THREE.MeshStandardMaterial({ ...maps, roughness: 0.94, normalScale: new THREE.Vector2(ROCKS.relief, ROCKS.relief) }), shared, `rock-${name}`, {
    probes: true,
    world: 'both',
    uniforms: { ...land.ground, uStoneTint: { value: new THREE.Vector3(...ROCKS.tints[name]) } },
    vertex: { declare: 'attribute vec2 aStand;\nvarying vec2 vStand;', body: 'vStand = aStand;' },
    declare: `varying vec2 vStand; uniform vec3 uStoneTint;\n${GROUND_PARS}`,
    fragment: `float stoneLight = groundLuma(diffuseColor.rgb);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(stoneLight) * ${triple(ROCKS.warm)}, ${ROCKS.greyed}) * uStoneTint * (0.88 + 0.24 * vStand.y);
float dustUp = vMirage.y - vStand.x + groundLuma(texture2D(tGrass, (vMirage.xz + vMirage.y) / 5.0).rgb) * 1.6 - 0.3;
diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(tSoil, vMirage.xz / 3.0).rgb * ${triple(ROCKS.dust.tint)}, (1.0 - smoothstep(0.0, ${ROCKS.dust.metres}, dustUp)) * ${ROCKS.dust.share});
${DAY_FILL_GLSL}`,
  })] as const));
  const fields = note.rocks.map((name, piece) => {
    const rows = Array.from({ length: count }, (_, row) => row).filter((row) => read(row, 'piece') === piece), set = name.split('-')[0] ?? '';
    const material = isSet(set) ? materials.get(set) : undefined;
    const meshes = [...ROCKS.levels, 'mirror' as const].map((level) => {
      const found = assets.kit.get(`${name}-${level === 'mirror' ? 'far' : level}`)?.[0]?.geometry, geometry = level === 'mirror' ? found?.clone() : found;
      if (!geometry || !material || rows.length === 0) return null;
      const cut = new THREE.InstancedBufferAttribute(new Float32Array(rows.length), 1), stand = new THREE.InstancedBufferAttribute(new Float32Array(rows.length * 2), 2), mesh = new THREE.InstancedMesh(geometry, material, rows.length);
      geometry.setAttribute('aCut', cut);
      geometry.setAttribute('aStand', stand);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.name = 'rocks';
      mesh.count = 0;
      mesh.userData[DETAIL] = true;
      mesh.layers.set(level === 'mirror' ? PROBE.layer : UNREFLECTED_LAYER);
      if (level === 'far') mesh.layers.enable(WATER_LAYER);
      group.add(mesh);
      return { mesh, cut, stand };
    });
    return { rows, meshes };
  });
  const stepped = createStepper(ROCKS.restep);
  return {
    group,
    update(at) {
      if (!stepped(at)) return;
      for (const { rows, meshes } of fields) {
        const used = [0, 0, 0, 0];
        for (const row of rows) {
          const x = read(row, 'x'), z = read(row, 'z'), away = Math.hypot(x - at.x, z - at.z), far = apart(at, x, z), seen = unseen(at, x, z, ROCKS.room) ? 2 : far < ROCKS.until[0] ? 0 : far < ROCKS.until[1] ? 1 : 2, matrix = matrices[row];
          if (!matrix) continue;
          for (const level of away < ROCKS.mirrored ? [seen, 3] : [seen]) {
            const field = meshes[level], slot = used[level] ?? 0;
            if (!field) continue;
            field.mesh.setMatrixAt(slot, matrix);
            field.cut.setX(slot, read(row, 'station') > ROCKS.cut.from && read(row, 'station') < ROCKS.cut.to ? 1 : 0);
            field.stand.setXY(slot, read(row, 'y') + 0.75, read(row, 'seed'));
            used[level] = slot + 1;
          }
        }
        meshes.forEach((field, level) => {
          if (!field) return;
          field.mesh.count = used[level] ?? 0;
          field.mesh.instanceMatrix.needsUpdate = field.cut.needsUpdate = field.stand.needsUpdate = true;
        });
      }
    },
  };
}
