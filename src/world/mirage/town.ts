import * as THREE from 'three';
import type { Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { DETAIL } from '../../render/vehicle-probe.ts';
import { fadedDepth } from './crossfade.ts';
import { HOUSE_ROW, type Dress } from './dress.ts';
import type { Facing } from './facing.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { harbourSite, insideHarbour, type SitePlace } from './ground-plan.ts';
import { createHerds, createSpots, HERD, measure, patchesOf, shellOf } from './herd.ts';
import { loadKit, type Kit } from './kit.ts';
import { plainTexture } from './land.ts';
import { baySheet } from './town-bays.ts';
import { shutterHues, washed, washHouses, type Quarter } from './town-paint.ts';
import { TOWN_SHADE_GLSL, townShade, type TownShade } from './town-shade.ts';
import { TOWN_FRAGMENT, TOWN_LIGHT, TOWN_NORMAL, TOWN_OCCLUDED, TOWN_PARS, TOWN_SKIN, TOWN_VERTEX, townLevel } from './town-skin.ts';

export const TOWN = {
  folder: 'mirage/houses',
  levels: [{ name: 'near', from: 0, until: 150 }, { name: 'far', from: 150, until: 0 }],
  step: 3,
  cell: 512,
  shares: ['whole', 'fading'],
  open: 0.7,
  farRough: 0.92,
  lone: { reach: 26, fewest: 3 },
  churches: ['house-08'],
  street: 21,
} as const;

type Level = (typeof TOWN.levels)[number]['name'];

export const quarterOf = (place: SitePlace): Quarter => (!insideHarbour(place) ? 'hill' : place.lateral < TOWN.street ? 'street' : 'quay');

export interface TownAssets {
  readonly kit: Kit;
  readonly near: { readonly map: THREE.Texture; readonly normalMap: THREE.Texture; readonly surface: THREE.Texture };
  readonly far: { readonly map: THREE.Texture; readonly normalMap: THREE.Texture };
  readonly mask: THREE.Texture;
}

export async function loadTown(): Promise<TownAssets> {
  const at = (name: string, colour: boolean): Promise<THREE.Texture> => plainTexture(`${TOWN.folder}/${name}.webp`, colour, true);
  const [kit, map, normalMap, surface, farMap, farNormal, mask] = await Promise.all([loadKit(`${TOWN.folder}/houses.bin`), at('house-colour', true), at('house-normal', false), at('house-surface', false), at('far-colour', true), at('far-normal', false), at('far-mask', false)]);
  return { kit, near: { map, normalMap, surface }, far: { map: farMap, normalMap: farNormal }, mask };
}

export interface TownView {
  readonly group: THREE.Group;
  update(at: Facing): void;
}

function material(level: Level, fading: boolean, assets: TownAssets, bays: THREE.Texture, shade: TownShade, shared: MirageUniforms): THREE.MeshStandardMaterial {
  const near = level === 'near', { map, normalMap } = assets[level], skin = new THREE.MeshStandardMaterial({ map, normalMap, roughness: near ? 1 : TOWN.farRough, metalness: near ? 1 : 0 });
  return finish(skin, shared, `town-${level}`, {
    probes: true,
    open: TOWN.open,
    ...(fading ? { fade: 'detail', world: 'both' } as const : {}),
    uniforms: { tTownMask: { value: assets.mask }, tTownSurface: { value: near ? assets.near.surface : null }, uTownLevel: { value: new THREE.Vector3(...townLevel(near)) }, tTownBays: { value: bays }, ...shade },
    vertex: TOWN_VERTEX,
    declare: `${TOWN_PARS}\n${TOWN_SHADE_GLSL.pars}`,
    normal: TOWN_NORMAL,
    fragment: TOWN_FRAGMENT,
    lit: `${TOWN_SHADE_GLSL.lit}\n${TOWN_LIGHT}`,
    occluded: TOWN_OCCLUDED,
  });
}

export function loneHouses(houses: Float32Array): boolean[] {
  const wide = Object.keys(HOUSE_ROW).length, places = Array.from({ length: houses.length / wide }, (_, row): readonly [number, number] => [houses[row * wide + HOUSE_ROW.x] ?? 0, houses[row * wide + HOUSE_ROW.z] ?? 0]);
  return places.map(([x, z], row) => places.filter(([otherX, otherZ], other) => other !== row && Math.hypot(otherX - x, otherZ - z) < TOWN.lone.reach).length < TOWN.lone.fewest);
}

export function buildTown(assets: TownAssets, dress: Dress, shared: MirageUniforms, track: Track): TownView {
  const group = new THREE.Group(), wide = Object.keys(HOUSE_ROW).length, { houses, note } = dress, count = houses.length / wide, read = (row: number, field: keyof typeof HOUSE_ROW): number => houses[row * wide + HOUSE_ROW[field]] ?? 0;
  const up = new THREE.Vector3(0, 1, 0), paint = new THREE.Color(), tints = new Float32Array(count * 4), kinds = new Float32Array(count), byPiece = note.houses.map((): number[] => []), lone = loneHouses(houses), order = Array.from({ length: count }, (_, row) => row);
  const shapes = (level: Level): (THREE.BufferGeometry | undefined)[] => note.houses.map((name) => assets.kit.get(`${name}-${level}`)?.[0]?.geometry), bays = baySheet(shapes('near'), shapes('far')), shade = townShade(dress, shapes('far')), places = order.map((row): readonly [number, number] => [read(row, 'x'), read(row, 'z')]), seeds = order.map((row) => read(row, 'seed')), { steps, colours } = TOWN_SKIN.shutters, hues = shutterHues(places, seeds, colours.length), site = harbourSite(track), washes = washHouses(places, seeds, order.map((row) => TOWN.churches.some((name) => name === note.houses[read(row, 'piece')])), places.map(([x, z]) => quarterOf(site(x, z))));
  const spots = createSpots(count, (row, into) => { into.makeRotationAxis(up, read(row, 'yaw')).setPosition(read(row, 'x'), read(row, 'y'), read(row, 'z')); });
  for (let row = 0; row < count; row++) {
    const { r, g, b } = washed(washes[row] ?? 0, paint.set(note.paints[read(row, 'paint')] ?? '#ffffff'), read(row, 'seed'));
    tints.set([r, g, b, read(row, 'seed')], row * 4);
    kinds[row] = read(row, 'piece') + (hues[row] ?? 0) / steps;
    spots.cut[row] = lone[row] ? -1 : 0;
    byPiece[read(row, 'piece')]?.push(row);
  }
  const skins = new Map(TOWN.levels.map(({ name }) => {
    const fading = material(name, true, assets, bays, shade, shared);
    return [name, { whole: { material: material(name, false, assets, bays, shade, shared) }, fading: { material: fading, depth: fadedDepth(fading, shared, { fade: 'detail', world: 'both' }) } }] as const;
  })), herds = createHerds(shared);
  note.houses.forEach((name, piece) => {
    const rows = byPiece[piece] ?? [], near = assets.kit.get(`${name}-near`)?.[0]?.geometry;
    if (rows.length === 0) return;
    if (near) measure(spots, rows, [near]);
    const patches = patchesOf(spots, rows, TOWN.cell);
    for (const { name: level, from, until } of TOWN.levels) {
      const geometry = assets.kit.get(`${name}-${level}`)?.[0]?.geometry, skin = skins.get(level);
      if (!geometry || !skin) continue;
      if (!geometry.getAttribute('color')) geometry.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(geometry.getAttribute('position').count * 4).fill(255), 4, true));
      for (const share of TOWN.shares) for (const mesh of herds.add({
        name: 'town', spots, patches, parts: [{ geometry: shellOf(geometry), ...skin[share] }], kept: [{ name: 'aPaint', wide: 4, from: tints }, { name: 'aHouse', wide: 1, from: kinds }],
        step: TOWN.step, inner: from, outer: until, casts: true, mirrored: level === 'far' && share === 'fading', share, phase: (piece * HERD.spread) % 1,
      })) {
        mesh.userData[DETAIL] = level === 'near';
        mesh.receiveShadow = true;
        mesh.layers.set(UNREFLECTED_LAYER);
        if (level === 'far') mesh.layers.enable(WATER_LAYER);
        group.add(mesh);
      }
    }
  });
  return { group, update: herds.update };
}
