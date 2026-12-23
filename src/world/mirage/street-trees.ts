import * as THREE from 'three';
import type { Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { seededRandom } from '../random.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { FLORA, type FloraAssets, type SpeciesName } from './flora.ts';
import { RETAINING, standBeside } from './retaining.ts';
import { createSpan, spanMesh, type SpanLevel, type SpanRow } from './span.ts';
import { wallTop } from './wall.ts';

export const STREET_TREES = {
  pavement: { from: 946, to: 1280, every: 13, lateral: 16.7, y: 0.16, scale: [1.25, 1.6] },
  promenade: { from: 662, to: 926, every: 15.5, lateral: 16.2, scale: [1.3, 1.9] },
  hanging: { from: 664, to: 926, every: 11, chance: 0.6, lateral: 14.05, scale: [0.9, 1.35] },
  levels: [['near', 0, 30], ['mid', 30, 95], ['far', 95, 320]],
  light: [0.27, 0.215, 0.14],
  bark: [0.62, 0.58, 0.52],
  leafCalm: 0.4,
  ivy: [0.34, 0.42, 0.22],
  ivyGain: 2.2,
  above: 0.4,
} as const;

const VERTEX = 'attribute vec4 color;\nvarying vec4 vTone;';

function leafMaterial(species: SpeciesName, sheet: string, assets: FloraAssets, shared: MirageUniforms): THREE.MeshStandardMaterial | null {
  const maps = assets.sheets.get(`${species}-${sheet}`), { tint } = FLORA.species[species], leafy = sheet === 'leaf', ivy = leafy && species === 'bougain';
  if (!maps) return null;
  return finish(new THREE.MeshStandardMaterial({ ...maps, roughness: leafy ? 0.7 : 0.95, side: THREE.DoubleSide, ...(leafy ? { alphaTest: FLORA.alpha } : {}) }), shared, `street-${species}-${sheet}`, {
    world: 'night', near: true, vertex: { declare: VERTEX, body: 'vTone = color;' }, declare: 'varying vec4 vTone; uniform vec3 uTreeTint; uniform float uTreeCalm;',
    uniforms: {
      uTreeTint: { value: ivy ? new THREE.Vector3(...STREET_TREES.ivy).multiplyScalar(STREET_TREES.ivyGain) : new THREE.Vector3(...(leafy ? tint : STREET_TREES.bark)) },
      uTreeCalm: { value: ivy ? 1 : STREET_TREES.leafCalm },
    },
    fragment: `float leafLuma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(leafLuma), uTreeCalm) * uTreeTint * (0.35 + 0.65 * vTone.r);
totalEmissiveRadiance += diffuseColor.rgb * vec3(${STREET_TREES.light.join(', ')}) * (0.4 + 0.6 * vTone.r);`,
  });
}

export interface StreetTrees {
  readonly group: THREE.Group;
  readonly pits: readonly { readonly station: number }[];
  update(station: number): void;
}

export function treeStations(): number[] {
  const { from, to, every } = STREET_TREES.pavement;
  return Array.from({ length: Math.floor((to - from) / every) }, (_, i) => from + i * every);
}

export function buildStreetTrees(track: Track, assets: FloraAssets, shared: MirageUniforms): StreetTrees {
  const group = new THREE.Group(), random = seededRandom(619), updates: ((station: number) => void)[] = [], { pavement, promenade, hanging } = STREET_TREES;
  const row = (station: number, lateral: number, y: number, scale: readonly [number, number]): SpanRow => {
    const { stand, lift } = standBeside(track, station, lateral), [x, z] = stand.at(0, 0), size = scale[0] + random() * (scale[1] - scale[0]);
    return { station, matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y + lift, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), random() * Math.PI * 2), new THREE.Vector3(size, size * (0.94 + 0.16 * random()), size)) };
  };
  const beds: { readonly species: SpeciesName; readonly variant: string; readonly rows: SpanRow[] }[] = [
    { species: 'olive', variant: 'a', rows: [] }, { species: 'olive', variant: 'b', rows: [] }, { species: 'bougain', variant: 'b', rows: [] }, { species: 'cypress', variant: 'b', rows: [] },
  ];
  treeStations().forEach((station, i) => beds[i % 2]?.rows.push(row(station, pavement.lateral, pavement.y, pavement.scale)));
  for (let station: number = promenade.from, i = 0; station < promenade.to; station += promenade.every, i++) beds[i % 5 === 3 ? 3 : i % 2]?.rows.push(row(station, promenade.lateral, wallTop(station) + RETAINING.above + 0.08, i % 5 === 3 ? [0.9, 1.1] : promenade.scale));
  for (let station: number = hanging.from; station < hanging.to; station += hanging.every) if (random() < hanging.chance) beds[2]?.rows.push(row(station, hanging.lateral, wallTop(station) + RETAINING.above + STREET_TREES.above, hanging.scale));
  const materials = new Map<string, THREE.MeshStandardMaterial | null>();
  for (const { species, variant, rows } of beds) {
    if (rows.length === 0) continue;
    const levels = STREET_TREES.levels.map(([level, from, to]): SpanLevel => ({
      reach: [from, to],
      meshes: (assets.kits.get(species)?.get(`${species}-${variant}-${level}`) ?? []).flatMap(({ material: sheet, geometry }) => {
        const key = `${species}-${sheet}`, material = materials.get(key) ?? leafMaterial(species, sheet, assets, shared);
        materials.set(key, material);
        if (!material) return [];
        const shape = new THREE.BufferGeometry();
        for (const name of ['position', 'normal', 'uv', 'color']) shape.setAttribute(name, geometry.getAttribute(name));
        shape.setIndex(geometry.getIndex());
        const mesh = spanMesh(shape, material, rows.length);
        mesh.name = 'flora';
        mesh.layers.set(UNREFLECTED_LAYER);
        group.add(mesh);
        return [mesh];
      }),
    }));
    updates.push(createSpan(rows, levels));
  }
  return { group, pits: treeStations().map((station) => ({ station })), update: (station) => updates.forEach((update) => update(station)) };
}
