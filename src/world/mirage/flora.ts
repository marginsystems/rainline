import * as THREE from 'three';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { DETAIL } from '../../render/vehicle-probe.ts';
import { DRAW_ORDER } from './draw-order.ts';
import { PLANT_ROW, type Dress } from './dress.ts';
import { createStepper, unseen, type Facing } from './facing.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { loadKit, type Kit } from './kit.ts';
import { plainTexture } from './land.ts';

export type FloraLevel = 'near' | 'mid' | 'far' | 'speck';

interface Growth {
  readonly shared?: string;
  readonly kit?: string;
  readonly folder: string;
  readonly sheets: readonly string[];
  readonly reach: readonly [number, number, number, number];
  readonly tint: readonly [number, number, number];
  readonly glow: number;
  readonly sway: number;
  readonly crown?: number;
}

export const FLORA = {
  levels: ['near', 'mid', 'far', 'speck'],
  restep: 5,
  cell: 48,
  cutFrom: 654,
  cutTo: 1332,
  alpha: 0.42,
  shadows: 2,
  mirrored: { from: 3, tallest: 1000 },
  fade: 0.12,
  sizes: [0.7, 1.6],
  behind: 120,
  crowns: { away: [150, 560], sink: [0.12, 0.93], thick: [0.3, 0.75] },
  species: {
    umbrella: { folder: 'flora', shared: 'flora', sheets: ['leaf', 'wood'], reach: [70, 220, 640, 1500], tint: [1.28, 1.36, 0.74], glow: 0.34, sway: 0.05, crown: 6.6 },
    cypress: { folder: 'flora', shared: 'flora', sheets: ['leaf', 'wood'], reach: [55, 170, 560, 1500], tint: [0.6, 0.68, 0.56], glow: 0.15, sway: 0.05 },
    olive: { folder: 'flora', shared: 'flora', sheets: ['leaf', 'wood'], reach: [42, 130, 420, 1100], tint: [0.84, 0.86, 0.72], glow: 0.4, sway: 0.04 },
    vine: { folder: 'flora', shared: 'flora', sheets: ['leaf', 'wood'], reach: [12, 34, 100, 340], tint: [0.66, 0.7, 0.42], glow: 0.42, sway: 0.03 },
    bougain: { folder: 'flora', shared: 'flora', sheets: ['leaf', 'wood'], reach: [24, 64, 170, 460], tint: [0.88, 0.8, 0.86], glow: 0.4, sway: 0.03 },
    agave: { folder: 'flora', shared: 'flora', sheets: ['leaf'], reach: [14, 36, 90, 220], tint: [0.7, 0.76, 0.6], glow: 0.16, sway: 0 },
    grass: { folder: 'flora', shared: 'flora', sheets: ['leaf'], reach: [8, 24, 70, 210], tint: [0.84, 0.8, 1.42], glow: 0.35, sway: 0.09 },
    scrub: { folder: 'flora', shared: 'flora', sheets: ['leaf', 'wood'], reach: [14, 42, 120, 460], tint: [0.86, 0.9, 0.68], glow: 0.4, sway: 0.03 },
    lucida: { folder: 'scans', sheets: ['leaf'], reach: [11, 40, 110, 420], tint: [0.7, 0.74, 0.54], glow: 0.4, sway: 0.03 },
    burchell: { folder: 'scans', sheets: ['leaf'], reach: [11, 42, 115, 450], tint: [0.76, 0.76, 0.56], glow: 0.38, sway: 0.035 },
    rooibos: { folder: 'scans', sheets: ['leaf'], reach: [7, 22, 60, 150], tint: [1.5, 1.4, 0.86], glow: 0.5, sway: 0.02 },
    didelta: { folder: 'scans', sheets: ['leaf'], reach: [10, 34, 100, 360], tint: [0.62, 0.64, 0.5], glow: 0.26, sway: 0.03 },
    straw: { folder: 'scans', sheets: ['leaf'], reach: [5, 19, 58, 130], tint: [1.3, 1.1, 0.74], glow: 0.7, sway: 0.05 },
  },
} as const satisfies { readonly species: Readonly<Record<string, Growth>> } & Record<string, unknown>;

export type SpeciesName = keyof typeof FLORA.species;
const isSpecies = (name: string): name is SpeciesName => name in FLORA.species;
export const speciesNames = (): SpeciesName[] => Object.keys(FLORA.species).filter(isSpecies);

interface Sheet { readonly map: THREE.Texture; readonly normalMap: THREE.Texture }

export interface FloraAssets {
  readonly kits: ReadonlyMap<SpeciesName, Kit>;
  readonly sheets: ReadonlyMap<string, Sheet>;
}

export async function loadFlora(): Promise<FloraAssets> {
  const names = speciesNames(), source = (name: SpeciesName): string => {
    const growth: Growth = FLORA.species[name];
    return `mirage/${growth.folder}/${growth.kit ?? name}`;
  };
  const kits = await Promise.all(names.map(async (name) => [name, await loadKit(`${source(name)}.bin`)] as const));
  const opened = new Map<string, Promise<Sheet>>(), open = (at: string): Promise<Sheet> => {
    const made = opened.get(at) ?? Promise.all([plainTexture(`${at}-colour.webp`, true, true), plainTexture(`${at}-normal.webp`, false, true)]).then(([map, normalMap]) => ({ map, normalMap }));
    opened.set(at, made);
    return made;
  };
  const sheets = await Promise.all(names.flatMap((name) => {
    const growth: Growth = FLORA.species[name];
    return growth.sheets.map(async (sheet) => [`${name}-${sheet}`, await open(growth.shared ? `mirage/${growth.shared}/${sheet}` : `${source(name)}-${sheet}`)] as const);
  }));
  return { kits: new Map(kits), sheets: new Map(sheets) };
}

const float = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));

const SWAY = `attribute vec2 aGrow;
attribute vec4 color;
varying vec3 vGrow; varying vec4 vTone;
uniform float uSway; uniform float uTime; uniform float uCrown;`;

const { away, sink, thick } = FLORA.crowns, CROWN = `#ifdef USE_INSTANCING
if (uCrown > 0.0) {
  float crownFar = smoothstep(${away.map(float).join(', ')}, distance(cameraPosition.xz, instanceMatrix[3].xz));
  float crownSink = mix(${sink.map(float).join(', ')}, crownFar), crownOver = transformed.y - uCrown;
  transformed.y = crownOver > 0.0 ? uCrown * (1.0 - crownSink) + crownOver * (1.0 + mix(${thick.map(float).join(', ')}, crownFar)) : transformed.y * (1.0 - crownSink);
}
#endif`;

function plantMaterial(name: SpeciesName, sheet: string, maps: Sheet, shared: MirageUniforms): THREE.MeshStandardMaterial {
  const growth: Growth = FLORA.species[name], { tint, glow, sway, crown } = growth, leafy = sheet === 'leaf';
  return finish(new THREE.MeshStandardMaterial({ ...maps, roughness: leafy ? 0.78 : 0.95, side: THREE.DoubleSide, ...(leafy ? { alphaTest: FLORA.alpha } : {}) }), shared, `flora-${sheet}-${name}`, {
    probes: true,
    leafy: true,
    world: 'both',
    uniforms: { uSway: { value: sway }, uCrown: { value: crown ?? 0 }, uPlantTint: { value: new THREE.Vector3(...tint) }, uPlantGlow: { value: glow } },
    vertex: {
      declare: SWAY,
      body: `${CROWN}
vTone = color;
vGrow = vec3(aGrow, transformed.y);
float swayAt = dot(vMirage.xz, vec2(0.23, 0.31)) + aGrow.x * 6.0;
transformed.xz += uSway * color.g * color.g * vec2(sin(uTime * 1.3 + swayAt), cos(uTime * 1.1 + swayAt * 1.4)) * (1.0 + 0.5 * sin(uTime * 5.1 + swayAt * 9.0) * color.b);`,
    },
    declare: 'varying vec3 vGrow; varying vec4 vTone; uniform vec3 uPlantTint; uniform float uPlantGlow;',
    fragment: `diffuseColor.rgb *= uPlantTint * mix(vec3(0.82, 0.86, 0.78), vec3(1.2, 1.12, 0.94), vGrow.x) * (0.4 + 0.6 * vTone.r);
#if NUM_DIR_LIGHTS > 0
  float leafBack = max(dot(-normal, directionalLights[0].direction), 0.0) * vTone.b * vTone.r;
  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.05, 1.12, 0.5) * directionalLights[0].color * leafBack * uPlantGlow * 0.31831;
#endif`,
  });
}

export interface FloraView {
  readonly group: THREE.Group;
  update(at: Facing): void;
}

interface Bed {
  readonly mesh: THREE.InstancedMesh;
  readonly cut: THREE.InstancedBufferAttribute;
  readonly grow: THREE.InstancedBufferAttribute;
}

export function buildFlora(assets: FloraAssets, dress: Dress, shared: MirageUniforms): FloraView {
  const group = new THREE.Group(), wide = Object.keys(PLANT_ROW).length, { plants, note } = dress, count = plants.length / wide;
  const read = (row: number, field: keyof typeof PLANT_ROW): number => plants[row * wide + PLANT_ROW[field]] ?? 0;
  const matrices = new Float32Array(count * 16), matrix = new THREE.Matrix4(), place = new THREE.Vector3(), turn = new THREE.Quaternion(), tall = new THREE.Vector3(), euler = new THREE.Euler();
  const cells = new Map<string, { readonly x: number; readonly z: number; readonly rows: Map<number, number[]> }>();
  for (let row = 0; row < count; row++) {
    const x = read(row, 'x'), z = read(row, 'z'), scale = read(row, 'scale'), piece = read(row, 'piece');
    matrix.compose(place.set(x, read(row, 'y'), z), turn.setFromEuler(euler.set(read(row, 'lean') * Math.sin(row), read(row, 'yaw'), read(row, 'lean') * Math.cos(row), 'YXZ')), tall.set(scale, scale * (0.88 + 0.24 * read(row, 'seed')), scale));
    matrix.toArray(matrices, row * 16);
    const cx = Math.floor(x / FLORA.cell), cz = Math.floor(z / FLORA.cell), key = `${cx},${cz}`, cell = cells.get(key) ?? { x: (cx + 0.5) * FLORA.cell, z: (cz + 0.5) * FLORA.cell, rows: new Map<number, number[]>() };
    cells.set(key, cell);
    cell.rows.set(piece, [...cell.rows.get(piece) ?? [], row]);
  }
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  const beds = note.plants.map((full, piece) => {
    const [name = '', variant = ''] = full.split('-'), rows = Array.from({ length: count }, (_, row) => row).filter((row) => read(row, 'piece') === piece);
    if (!isSpecies(name)) return { reach: [0, 0, 0, 0] as const, levels: [] as Bed[][] };
    const kit = assets.kits.get(name), growth: Growth = FLORA.species[name], { reach } = growth;
    const levels = FLORA.levels.map((level, step): Bed[] => {
      const outer = reach[step] ?? 0, most = rows.length === 0 ? 0 : crowd(rows, read, outer);
      return (kit?.get(`${growth.kit ?? name}-${variant}-${level}`) ?? []).flatMap(({ material: sheet, geometry }) => {
        const maps = assets.sheets.get(`${name}-${sheet}`), key = `${name}-${sheet}`;
        if (!maps || most === 0) return [];
        const material = materials.get(key) ?? plantMaterial(name, sheet, maps, shared);
        materials.set(key, material);
        const cut = new THREE.InstancedBufferAttribute(new Float32Array(most), 1), grow = new THREE.InstancedBufferAttribute(new Float32Array(most * 2), 2), mesh = new THREE.InstancedMesh(geometry, material, most);
        geometry.setAttribute('aCut', cut);
        geometry.setAttribute('aGrow', grow);
        mesh.name = 'flora';
        mesh.renderOrder = DRAW_ORDER.plants;
        mesh.userData[DETAIL] = true;
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.castShadow = step < FLORA.shadows;
        mesh.receiveShadow = true;
        mesh.layers.set(UNREFLECTED_LAYER);
        if (step >= FLORA.mirrored.from && outer > FLORA.mirrored.tallest) mesh.layers.enable(WATER_LAYER);
        group.add(mesh);
        return [{ mesh, cut, grow }];
      });
    });
    return { reach, levels };
  });
  const stepped = createStepper(FLORA.restep), corner = FLORA.cell * Math.SQRT1_2;
  return {
    group,
    update(at) {
      if (!stepped(at)) return;
      const { x, z } = at;
      const used = beds.map(({ levels }) => levels.map(() => 0));
      for (const cell of cells.values()) {
        const near = Math.hypot(cell.x - x, cell.z - z) - corner, hidden = unseen(at, cell.x, cell.z, corner);
        for (const [piece, rows] of cell.rows) {
          const bed = beds[piece], counts = used[piece];
          if (!bed || !counts || near > (hidden ? Math.min(FLORA.behind, bed.reach[3]) : bed.reach[3] * FLORA.sizes[1])) continue;
          for (const row of rows) {
            const away = Math.hypot((plants[row * wide + PLANT_ROW.x] ?? 0) - x, (plants[row * wide + PLANT_ROW.z] ?? 0) - z), size = Math.min(FLORA.sizes[1], Math.max(FLORA.sizes[0], plants[row * wide + PLANT_ROW.scale] ?? 1)), seen = bed.reach.findIndex((reach, step) => (step < 3 ? away / at.detail : away) < reach * size), level = hidden && seen >= 0 ? Math.min(3, seen + 1) : seen, slot = counts[level];
            if (slot === undefined) continue;
            for (const { mesh, cut, grow } of bed.levels[level] ?? []) {
              if (slot >= mesh.instanceMatrix.count) continue;
              mesh.instanceMatrix.array.set(matrices.subarray(row * 16, row * 16 + 16), slot * 16);
              const outer = bed.reach[3] * size, shrink = Math.min(1, (outer - away) / (outer * FLORA.fade)), station = plants[row * wide + PLANT_ROW.station] ?? 0;
              if (shrink < 1) for (let k = 0; k < 11; k++) mesh.instanceMatrix.array[slot * 16 + k] = (mesh.instanceMatrix.array[slot * 16 + k] ?? 0) * shrink;
              cut.setX(slot, station > FLORA.cutFrom && station < FLORA.cutTo ? 1 : 0);
              grow.setXY(slot, plants[row * wide + PLANT_ROW.seed] ?? 0, plants[row * wide + PLANT_ROW.y] ?? 0);
            }
            counts[level] = slot + 1;
          }
        }
      }
      beds.forEach(({ levels }, piece) => levels.forEach((level, step) => {
        const total = used[piece]?.[step] ?? 0;
        for (const { mesh, cut, grow } of level) {
          mesh.count = Math.min(total, mesh.instanceMatrix.count);
          for (const attribute of [mesh.instanceMatrix, cut, grow]) {
            attribute.clearUpdateRanges();
            attribute.addUpdateRange(0, mesh.count * attribute.itemSize);
            attribute.needsUpdate = mesh.count > 0;
          }
          mesh.visible = mesh.count > 0;
        }
      }));
    },
  };
}

function crowd(rows: readonly number[], read: (row: number, field: 'x' | 'z') => number, reach: number): number {
  const wide = Math.max(8, reach * 1.6), counts = new Map<string, number>();
  for (const row of rows) {
    const cx = Math.floor(read(row, 'x') / wide), cz = Math.floor(read(row, 'z') / wide);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) counts.set(`${cx + i},${cz + j}`, (counts.get(`${cx + i},${cz + j}`) ?? 0) + 1);
  }
  return Math.min(rows.length, Math.max(1, ...counts.values()));
}
