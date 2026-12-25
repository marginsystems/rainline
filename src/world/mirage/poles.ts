import * as THREE from 'three';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { fadedDepth } from './crossfade.ts';
import { POLE_ROW, type Dress } from './dress.ts';
import type { Facing } from './facing.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { createHerds, createSpots, measure, patchesOf, type HerdPart } from './herd.ts';
import { loadKit, type Kit } from './kit.ts';
import { plainTexture } from './land.ts';

export const POLE_LINE = {
  folder: 'mirage/poles',
  levels: [{ name: 'near', from: 0, until: 42, step: 2 }, { name: 'mid', from: 42, until: 120, step: 4 }, { name: 'far', from: 120, until: 0, step: 8 }],
  scale: 1.5,
  hooks: [[-0.57, 5.12], [-0.2, 5.12], [0.2, 5.12], [0.57, 5.12]],
  longest: 64,
  sag: 0.026,
  pieces: 14,
  wire: 0.013,
  wireColour: 0x3a342c,
  woodTint: [0.86, 0.78, 0.68],
} as const;

const SHEETS = ['pole', 'fittings'] as const;
type SheetName = (typeof SHEETS)[number];

export interface PoleAssets {
  readonly kit: Kit;
  readonly sheets: ReadonlyMap<string, { readonly map: THREE.Texture; readonly normalMap: THREE.Texture; readonly aoMap: THREE.Texture }>;
}

export async function loadPoles(): Promise<PoleAssets> {
  const at = (sheet: SheetName, name: string, colour: boolean): Promise<THREE.Texture> => plainTexture(`${POLE_LINE.folder}/${sheet}-${name}.webp`, colour, true);
  const [kit, ...sheets] = await Promise.all([loadKit(`${POLE_LINE.folder}/poles.bin`), ...SHEETS.map(async (sheet) => {
    const [map, normalMap, aoMap] = await Promise.all([at(sheet, 'colour', true), at(sheet, 'normal', false), at(sheet, 'surface', false)]);
    return [sheet, { map, normalMap, aoMap }] as const;
  })]);
  return { kit, sheets: new Map(sheets) };
}

export interface PoleView {
  readonly group: THREE.Group;
  update(at: Facing): void;
}

export function sagging(from: THREE.Vector3, to: THREE.Vector3, share: number): THREE.Vector3 {
  const drop = from.distanceTo(to) * POLE_LINE.sag * 4 * share * (1 - share);
  return from.clone().lerp(to, share).setY(from.y + (to.y - from.y) * share - drop);
}

export function buildPoles(assets: PoleAssets, dress: Dress, shared: MirageUniforms): PoleView {
  const group = new THREE.Group(), wide = Object.keys(POLE_ROW).length, { poles, note } = dress, count = poles.length / wide, read = (row: number, field: keyof typeof POLE_ROW): number => poles[row * wide + POLE_ROW[field]] ?? 0;
  const { scale } = POLE_LINE, matrices = Array.from({ length: count }, (_, row) => new THREE.Matrix4().compose(
    new THREE.Vector3(read(row, 'x'), read(row, 'y'), read(row, 'z')),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(read(row, 'lean') * 0.6, read(row, 'yaw'), read(row, 'lean'), 'YXZ')),
    new THREE.Vector3(scale, scale, scale),
  )), spots = createSpots(count, (row, into) => { into.copy(matrices[row] ?? new THREE.Matrix4()); });
  spots.cut.fill(1);
  const skins = new Map([...assets.sheets].map(([sheet, maps]) => [sheet, finish(new THREE.MeshStandardMaterial({ ...maps, roughnessMap: maps.aoMap, metalnessMap: maps.aoMap, roughness: 1, metalness: 1 }), shared, `pole-${sheet}`, {
    probes: true, world: 'both', fade: 'detail', uniforms: { uPoleTint: { value: sheet === 'pole' ? new THREE.Vector3(...POLE_LINE.woodTint) : new THREE.Vector3(1, 1, 1) } }, declare: 'uniform vec3 uPoleTint;', fragment: 'diffuseColor.rgb *= uPoleTint;',
  })] as const));
  const depths = new Map([...skins].map(([sheet, skin]) => [sheet, fadedDepth(skin, shared, { fade: 'detail', world: 'both' })] as const)), herds = createHerds(shared);
  note.poles.forEach((name, piece) => {
    const rows = Array.from({ length: count }, (_, row) => row).filter((row) => read(row, 'piece') === piece), shapes = (level: string): HerdPart[] => (assets.kit.get(`${name}-${level}`) ?? []).flatMap(({ material, geometry }) => {
      const skin = skins.get(material);
      return skin ? [{ geometry, material: skin, depth: depths.get(material) }] : [];
    });
    if (rows.length === 0) return;
    measure(spots, rows, shapes('near').map(({ geometry }) => geometry));
    const patches = patchesOf(spots, rows);
    for (const { name: level, from, until, step } of POLE_LINE.levels) for (const mesh of herds.add({ name: 'poles', spots, patches, parts: shapes(level), inner: from, outer: until, step, casts: true })) {
      mesh.receiveShadow = true;
      mesh.layers.set(UNREFLECTED_LAYER);
      group.add(mesh);
    }
  });

  const segments: THREE.Matrix4[] = [], ahead = new THREE.Vector3(), forward = new THREE.Vector3(0, 0, 1), turn = new THREE.Quaternion();
  for (let row = 1; row < count; row++) {
    const a = matrices[row - 1], b = matrices[row];
    if (!a || !b || new THREE.Vector3().setFromMatrixPosition(a).distanceTo(new THREE.Vector3().setFromMatrixPosition(b)) > POLE_LINE.longest) continue;
    for (const [x, y] of POLE_LINE.hooks) {
      const from = new THREE.Vector3(x, y, 0).applyMatrix4(a), to = new THREE.Vector3(x, y, 0).applyMatrix4(b);
      for (let i = 0; i < POLE_LINE.pieces; i++) {
        const start = sagging(from, to, i / POLE_LINE.pieces), end = sagging(from, to, (i + 1) / POLE_LINE.pieces), length = start.distanceTo(end);
        segments.push(new THREE.Matrix4().compose(start.clone().lerp(end, 0.5), turn.setFromUnitVectors(forward, ahead.subVectors(end, start).normalize()), new THREE.Vector3(POLE_LINE.wire, POLE_LINE.wire, length)));
      }
    }
  }
  const strand = new THREE.BoxGeometry(1, 1, 1).setAttribute('aFade', new THREE.InstancedBufferAttribute(Float32Array.from({ length: segments.length * 4 }, (_, i) => (i % 4 === 3 ? 1 : 0)), 4));
  const wires = new THREE.InstancedMesh(strand, finish(new THREE.MeshStandardMaterial({ color: POLE_LINE.wireColour, roughness: 0.7, transparent: true, depthWrite: false }), shared, 'pole-wire', { family: 'ropes', slim: true, world: 'both', fade: 'detail', fragment: 'diffuseColor.a *= clamp(vSlim * 1.35, 0.0, 1.0);' }), segments.length);
  segments.forEach((segment, i) => wires.setMatrixAt(i, segment));
  wires.name = 'wires';
  wires.frustumCulled = false;
  wires.layers.set(UNREFLECTED_LAYER);
  wires.layers.enable(WATER_LAYER);
  group.add(wires);

  return { group, update: herds.update };
}
