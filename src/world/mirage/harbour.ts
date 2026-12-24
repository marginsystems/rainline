import * as THREE from 'three';
import { mod } from '../../../sim/math.ts';
import { STATION } from '../../../sim/mirage/course.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { surfaceMaps } from '../surfaces.ts';
import { takesLight } from './baked.ts';
import { finish, type FinishOptions, type MirageUniforms } from './finish.ts';
import { LAND } from './ground-plan.ts';
import { QUAY_PARS, quayFragment, type QuayWall } from './quay.ts';
import { Solid } from './solid.ts';

export const HARBOUR = {
  hidden: [STATION.tunnelFrom + 60, STATION.tunnelTo - 60],
  rows: [{ station: 1806, lift: 3.4 }, { station: 1824, lift: 9.5 }, { station: 1843, lift: 18 }, { station: 1862, lift: 27 }],
  lateral: [17.5, 236],
  stepBack: 9,
  square: [2, 70, -0.04],
  retaining: { back: 67, lateral: [22, 84], height: 19 },
  paint: 2.5,
  quay: { back: 1, deep: 24 },
  stone: [0.74, 0.64, 0.5],
  cell: [3.2, 2.6],
} as const;

export interface HarbourView {
  readonly group: THREE.Group;
  update(station: number): void;
}

export function harbourPlace(track: Track): { readonly yaw: number; readonly place: (lateral: number, back: number) => readonly [number, number] } {
  const at = frameAlong(track, mod(HARBOUR.rows[0].station, track.length), { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
  return { yaw: Math.atan2(-at.tx, -at.tz), place: (lateral, back) => [at.x + at.nx * lateral + at.tx * back, at.z + at.nz * lateral + at.tz * back] };
}

export const quayTop = (level: number): number => (HARBOUR.rows[level]?.lift ?? 0) + (level === 0 ? -0.2 : 0.2);

export function quaySolid(track: Track): Solid {
  const quay = new Solid(), { yaw, place } = harbourPlace(track), [from, to] = HARBOUR.lateral;
  HARBOUR.rows.forEach((row, level) => {
    const [qx, qz] = place((from + level * HARBOUR.stepBack + to) / 2 - 1, row.station - HARBOUR.rows[0].station + (level === 0 ? HARBOUR.quay.back : 2)), high = quayTop(level), low = level === 0 ? LAND.seaLevel - 6 : (HARBOUR.rows[level - 1]?.lift ?? 0) - 1;
    quay.box({ x: qx, z: qz, y: (high + low) / 2, yaw, size: [to - from - level * HARBOUR.stepBack + 6, high - low, level === 0 ? HARBOUR.quay.deep : 20], colour: HARBOUR.stone, cell: HARBOUR.cell });
  });
  const [left, right, level] = HARBOUR.square, [sx, sz] = place((left + right) / 2, 28);
  quay.box({ x: sx, z: sz, y: level - 0.5, yaw, size: [right - left, 1, 80], colour: HARBOUR.stone, cell: HARBOUR.cell });
  const { retaining } = HARBOUR, [rx, rz] = place((retaining.lateral[0] + retaining.lateral[1]) / 2, retaining.back);
  quay.box({ x: rx, z: rz, y: retaining.height / 2 - 1, yaw, size: [retaining.lateral[1] - retaining.lateral[0], retaining.height, 3], colour: HARBOUR.stone, cell: HARBOUR.cell });
  return quay;
}

export function quayWall(track: Track): QuayWall {
  const { place } = harbourPlace(track), [x, z] = place(0, 0), [nx, nz] = place(1, 0), [bx, bz] = place(0, 1), along = [nx - x, nz - z] as const;
  return { along, inland: [bx - x, bz - z], start: x * along[0] + z * along[1] + HARBOUR.lateral[0], top: quayTop(0), terraces: HARBOUR.rows.slice(1).map((_, below) => ({ foot: HARBOUR.rows[below]?.lift ?? 0, top: quayTop(below + 1) })) };
}

export function buildHarbour(track: Track, shared: MirageUniforms): HarbourView {
  const group = new THREE.Group();
  const skin = (solid: Solid, name: 'stucco', scale: number, key: string, options: FinishOptions): void => {
    const maps = surfaceMaps(name, 1 / scale), mesh = takesLight(new THREE.Mesh(solid.geometry(), finish(new THREE.MeshStandardMaterial({ map: maps.map, normalMap: maps.normalMap, color: new THREE.Color().setScalar(HARBOUR.paint), roughnessMap: maps.roughnessMap, vertexColors: true, roughness: 1 }), shared, key, { ...options, baked: true })), { key });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.layers.set(UNREFLECTED_LAYER);
    mesh.layers.enable(WATER_LAYER);
    group.add(mesh);
  };
  skin(quaySolid(track), 'stucco', 5, 'harbour-quay', { declare: QUAY_PARS, fragment: quayFragment(quayWall(track)) });
  return {
    group,
    update(station) {
      group.visible = station < HARBOUR.hidden[0] || station > HARBOUR.hidden[1];
    },
  };
}
