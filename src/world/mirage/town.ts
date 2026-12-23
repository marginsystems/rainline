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
  lone: { reach: 26, fewest: 3 },
  shutters: { colours: [[0.075, 0.145, 0.095], [0.105, 0.17, 0.2], [0.17, 0.095, 0.05], [0.13, 0.19, 0.15]], share: 0.82, darkest: [0.15, 0.3], ruddy: [1.35, 1.7] },
  plaster: { streak: [1.05, 0.12], patch: [0.2, 0.34], stain: [0.2, 0.155, 0.11], stained: 0.42, bleach: [1.2, 1.14, 1.04], roof: [1.3, 0.98, 0.8] },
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
const pair = (value: readonly number[]): string => value.map((n) => n.toFixed(3)).join(', ');

const WEATHER_PARS = `float townNoise(vec2 p){
  vec2 cell = floor(p), inside = fract(p);
  inside = inside * inside * (3.0 - 2.0 * inside);
  return mix(mix(shardHash(cell), shardHash(cell + vec2(1.0, 0.0)), inside.x), mix(shardHash(cell + vec2(0.0, 1.0)), shardHash(cell + vec2(1.0, 1.0)), inside.x), inside.y);
}`;

const WEATHER = `float townDay = (1.0 - uTurn) * (1.0 - uDusk);
if (townDay > 0.0) {
  float townLuma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), townRuddy = smoothstep(${pair(TOWN.shutters.ruddy)}, diffuseColor.r / max(diffuseColor.b, 0.004));
  float townFit = clamp((1.0 - townTone.r) * (1.0 - townTone.b), 0.0, 1.0), townRise = abs(inverseTransformDirection(normal, viewMatrix).y);
  float townPick = floor(fract(vPaint.a * 7.31) * 4.0);
  vec3 townShutter = townPick < 1.0 ? ${triple(TOWN.shutters.colours[0])} : townPick < 2.0 ? ${triple(TOWN.shutters.colours[1])} : townPick < 3.0 ? ${triple(TOWN.shutters.colours[2])} : ${triple(TOWN.shutters.colours[3])};
  float townWall = 1.0 - smoothstep(0.3, 0.6, townRise);
  diffuseColor.rgb = mix(diffuseColor.rgb, townShutter * (0.62 + townLuma * 4.0), townFit * townWall * (1.0 - townRuddy) * (1.0 - smoothstep(${pair(TOWN.shutters.darkest)}, townLuma)) * ${TOWN.shutters.share.toFixed(3)} * townDay);
  vec2 townAt = vec2(vMirage.x + vMirage.z, vMirage.y);
  float townStreak = smoothstep(0.42, 0.9, townNoise(townAt * vec2(${pair(TOWN.plaster.streak)}) + vPaint.a * 90.0)), townPatch = townNoise(townAt * vec2(${pair(TOWN.plaster.patch)}) + vPaint.a * 40.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * ${triple(TOWN.plaster.bleach)}, smoothstep(0.5, 0.85, townPatch) * townTone.r * townDay);
  diffuseColor.rgb = mix(diffuseColor.rgb, ${triple(TOWN.plaster.stain)}, townStreak * (1.0 - smoothstep(0.3, 0.75, townPatch)) * townTone.r * townWall * ${TOWN.plaster.stained.toFixed(3)} * townDay);
  diffuseColor.rgb *= mix(vec3(1.0), ${triple(TOWN.plaster.roof)}, townFit * townRuddy * townDay);
}`;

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
    declare: `varying vec4 vPaint;\nvarying vec4 vTone;\nuniform sampler2D tTownMask;\n${WEATHER_PARS}`,
    fragment: `vec4 townTone = ${near ? 'vTone' : 'vec4(texture2D(tTownMask, vMapUv).rgb, 1.0)'};
vec3 townPaint = mix(vPaint.rgb, vec3(dot(vPaint.rgb, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.08, 1.0, 0.9), ${TOWN.faded});
diffuseColor.rgb *= mix(vec3(1.0), townPaint, townTone.r) * mix(0.42, 1.0, townTone.g) * ${TOWN.gain.toFixed(3)};
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * ${triple(glass.tint)}, townTone.b);
${WEATHER}
roughnessFactor = mix(roughnessFactor, ${glass.rough.toFixed(3)}, townTone.b);
if (uTurn > 0.0 || uDusk > 0.0) {
  vec3 paneCell = floor(vMirage / vec3(1.9, 3.1, 1.9));
  float paneWho = shardHash(paneCell.xz + paneCell.y * 5.3 + vPaint.a * 41.0);
  vec3 paneGlow = mix(${triple(lit.warm)}, ${triple(lit.pale)}, fract(paneWho * 17.3)) * (0.35 + fract(paneWho * 41.7)) * step(1.0 - ${lit.share.toFixed(2)}, paneWho);
  totalEmissiveRadiance += (paneGlow * townTone.b * ${lit.bright.toFixed(2)} + diffuseColor.rgb * ${triple(lit.wash)}) * max(uTurn, uDusk * 0.55);
}`,
  });
}

export function loneHouses(houses: Float32Array): boolean[] {
  const wide = Object.keys(HOUSE_ROW).length, places = Array.from({ length: houses.length / wide }, (_, row): readonly [number, number] => [houses[row * wide + HOUSE_ROW.x] ?? 0, houses[row * wide + HOUSE_ROW.z] ?? 0]);
  return places.map(([x, z], row) => places.filter(([otherX, otherZ], other) => other !== row && Math.hypot(otherX - x, otherZ - z) < TOWN.lone.reach).length < TOWN.lone.fewest);
}

export function buildTown(assets: TownAssets, dress: Dress, shared: MirageUniforms): TownView {
  const group = new THREE.Group(), wide = Object.keys(HOUSE_ROW).length, { houses, note } = dress, count = houses.length / wide, read = (row: number, field: keyof typeof HOUSE_ROW): number => houses[row * wide + HOUSE_ROW[field]] ?? 0;
  const up = new THREE.Vector3(0, 1, 0), paint = new THREE.Color(), tints = new Float32Array(count * 4), matrices = Array.from({ length: count }, (_, row) => {
    paint.set(note.paints[read(row, 'paint')] ?? '#ffffff').multiplyScalar(TOWN.fade[0] + (TOWN.fade[1] - TOWN.fade[0]) * read(row, 'seed'));
    tints.set([paint.r, paint.g, paint.b, read(row, 'seed')], row * 4);
    return new THREE.Matrix4().makeRotationAxis(up, read(row, 'yaw')).setPosition(read(row, 'x'), read(row, 'y'), read(row, 'z'));
  });
  const lone = loneHouses(houses);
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
          if (!field || !matrix || lone[row] && shared.uTurn.value < 1) continue;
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
