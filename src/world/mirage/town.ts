import * as THREE from 'three';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { DETAIL } from '../../render/vehicle-probe.ts';
import { HOUSE_ROW, type Dress } from './dress.ts';
import { apart, createStepper, unseen, type Facing } from './facing.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { loadKit, type Kit } from './kit.ts';
import { plainTexture } from './land.ts';

export const TOWN = {
  folder: 'mirage/houses',
  levels: ['near', 'far'],
  until: 150,
  room: 11,
  restep: 9,
  gain: 0.9,
  faded: 0.24,
  open: 0.55,
  fade: [0.86, 1.1],
  glass: { rough: 0.12, tint: [0.32, 0.36, 0.4] },
  lit: { share: 0.46, warm: [1, 0.6, 0.27], pale: [1, 0.8, 0.56], bright: 1.7, wash: [0.05, 0.034, 0.02] },
} as const;

type Level = (typeof TOWN.levels)[number];

export interface TownAssets {
  readonly kit: Kit;
  readonly near: { readonly map: THREE.Texture; readonly normalMap: THREE.Texture; readonly aoMap: THREE.Texture };
  readonly far: { readonly map: THREE.Texture; readonly normalMap: THREE.Texture };
  readonly mask: THREE.Texture;
}

export async function loadTown(): Promise<TownAssets> {
  const at = (name: string, colour: boolean): Promise<THREE.Texture> => plainTexture(`${TOWN.folder}/${name}.webp`, colour, true);
  const [kit, map, normalMap, aoMap, farMap, farNormal, mask] = await Promise.all([loadKit(`${TOWN.folder}/houses.bin`), at('house-colour', true), at('house-normal', false), at('house-surface', false), at('far-colour', true), at('far-normal', false), at('far-mask', false)]);
  return { kit, near: { map, normalMap, aoMap }, far: { map: farMap, normalMap: farNormal }, mask };
}

export interface TownView {
  readonly group: THREE.Group;
  update(at: Facing): void;
}

const triple = (value: readonly number[]): string => `vec3(${value.map((n) => n.toFixed(3)).join(', ')})`;

function material(level: Level, assets: TownAssets, shared: MirageUniforms): THREE.MeshStandardMaterial {
  const near = level === 'near', { glass, lit } = TOWN;
  const skin = near
    ? new THREE.MeshStandardMaterial({ ...assets.near, roughnessMap: assets.near.aoMap, metalnessMap: assets.near.aoMap, roughness: 1, metalness: 1 })
    : new THREE.MeshStandardMaterial({ ...assets.far, roughness: 0.92 });
  return finish(skin, shared, `town-${level}`, {
    probes: true,
    open: TOWN.open,
    uniforms: { tTownMask: { value: assets.mask } },
    vertex: { declare: 'attribute vec4 aPaint;\nattribute vec4 color;\nvarying vec4 vPaint;\nvarying vec4 vTone;', body: 'vPaint = aPaint;\nvTone = color;' },
    declare: 'varying vec4 vPaint;\nvarying vec4 vTone;\nuniform sampler2D tTownMask;',
    fragment: `vec4 townTone = ${near ? 'vTone' : 'vec4(texture2D(tTownMask, vMapUv).rgb, 1.0)'};
vec3 townPaint = mix(vPaint.rgb, vec3(dot(vPaint.rgb, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.08, 1.0, 0.9), ${TOWN.faded});
diffuseColor.rgb *= mix(vec3(1.0), townPaint, townTone.r) * mix(0.42, 1.0, townTone.g) * ${TOWN.gain.toFixed(3)};
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * ${triple(glass.tint)}, townTone.b);
roughnessFactor = mix(roughnessFactor, ${glass.rough.toFixed(3)}, townTone.b);
if (uTurn > 0.0 || uDusk > 0.0) {
  vec3 paneCell = floor(vMirage / vec3(1.9, 3.1, 1.9));
  float paneWho = shardHash(paneCell.xz + paneCell.y * 5.3 + vPaint.a * 41.0);
  vec3 paneGlow = mix(${triple(lit.warm)}, ${triple(lit.pale)}, fract(paneWho * 17.3)) * (0.35 + fract(paneWho * 41.7)) * step(1.0 - ${lit.share.toFixed(2)}, paneWho);
  totalEmissiveRadiance += (paneGlow * townTone.b * ${lit.bright.toFixed(2)} + diffuseColor.rgb * ${triple(lit.wash)}) * max(uTurn, uDusk * 0.55);
}`,
  });
}

export function buildTown(assets: TownAssets, dress: Dress, shared: MirageUniforms): TownView {
  const group = new THREE.Group(), wide = Object.keys(HOUSE_ROW).length, { houses, note } = dress, count = houses.length / wide, read = (row: number, field: keyof typeof HOUSE_ROW): number => houses[row * wide + HOUSE_ROW[field]] ?? 0;
  const up = new THREE.Vector3(0, 1, 0), paint = new THREE.Color(), tints = new Float32Array(count * 4), matrices = Array.from({ length: count }, (_, row) => {
    paint.set(note.paints[read(row, 'paint')] ?? '#ffffff').multiplyScalar(TOWN.fade[0] + (TOWN.fade[1] - TOWN.fade[0]) * read(row, 'seed'));
    tints.set([paint.r, paint.g, paint.b, read(row, 'seed')], row * 4);
    return new THREE.Matrix4().makeRotationAxis(up, read(row, 'yaw')).setPosition(read(row, 'x'), read(row, 'y'), read(row, 'z'));
  });
  const skins = { near: material('near', assets, shared), far: material('far', assets, shared) };
  const fields = note.houses.map((name, piece) => {
    const rows = Array.from({ length: count }, (_, row) => row).filter((row) => read(row, 'piece') === piece);
    const meshes = TOWN.levels.map((level) => {
      const geometry = assets.kit.get(`${name}-${level}`)?.[0]?.geometry;
      if (!geometry || rows.length === 0) return null;
      if (!geometry.getAttribute('color')) geometry.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(geometry.getAttribute('position').count * 4).fill(255), 4, true));
      const tint = new THREE.InstancedBufferAttribute(new Float32Array(rows.length * 4), 4), mesh = new THREE.InstancedMesh(geometry, skins[level], rows.length);
      geometry.setAttribute('aPaint', tint);
      mesh.name = 'town';
      mesh.userData[DETAIL] = level === 'near';
      mesh.count = 0;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.layers.set(UNREFLECTED_LAYER);
      if (level === 'far') mesh.layers.enable(WATER_LAYER);
      group.add(mesh);
      return { mesh, tint };
    });
    return { rows, meshes };
  });
  const stepped = createStepper(TOWN.restep);
  return {
    group,
    update(at) {
      if (!stepped(at)) return;
      for (const { rows, meshes } of fields) {
        const used = [0, 0];
        for (const row of rows) {
          const x = read(row, 'x'), z = read(row, 'z'), level = !unseen(at, x, z, TOWN.room) && apart(at, x, z) < TOWN.until ? 0 : 1, field = meshes[level], matrix = matrices[row], slot = used[level] ?? 0;
          if (!field || !matrix) continue;
          field.mesh.setMatrixAt(slot, matrix);
          field.tint.array.set(tints.subarray(row * 4, row * 4 + 4), slot * 4);
          used[level] = slot + 1;
        }
        meshes.forEach((field, level) => {
          if (!field) return;
          field.mesh.count = used[level] ?? 0;
          field.mesh.visible = field.mesh.count > 0;
          field.mesh.instanceMatrix.needsUpdate = field.tint.needsUpdate = true;
        });
      }
    },
  };
}
