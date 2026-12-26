import * as THREE from 'three';
import type { Track } from '../../../sim/track.ts';
import { ruinPlace } from './aqueduct.ts';
import { PLANT_ROW, type Dress } from './dress.ts';
import { beforeBoard, onLookout } from './festa-plan.ts';
import { inStation } from './station-ground.ts';
import { underDeck } from './way-deck.ts';

export const CLEARINGS = {
  crowns: { umbrella: 4.4, olive: 1.9, cypress: 0.9 },
  tops: { umbrella: 11.7, cypress: 9.6, olive: 4.8 },
  shrubs: ['burchell', 'lucida', 'bougain', 'olive'],
  ruin: { half: 2.95, from: -77, to: 36, stone: [[-73.4, -57.6], [-53.8, -52.2], [-50.8, -28.2], [-21.4, -12.4], [12.4, 19.9], [30.6, 35.4]] },
  board: { trees: { across: 8.6, ahead: [-6, 62] }, shrubs: { across: 8.2, ahead: [-1.2, 21] } },
} as const;

const sizeOf = (sizes: Readonly<Record<string, number>>, name: string): number => Object.entries(sizes).find(([kind]) => name.startsWith(kind))?.[1] ?? 0;
const crownOf = (name: string): number => sizeOf(CLEARINGS.crowns, name);

export function throughStone(x: number, z: number, crown: number): boolean {
  const { half, from, to, stone } = CLEARINGS.ruin;
  if (crown > 0) return x > from && x < to && Math.abs(z) < half + crown;
  return Math.abs(z) < half && stone.some(([low, high]) => x > low && x < high);
}

export function beforeLetters(name: string, across: number, ahead: number): boolean {
  const { trees, shrubs } = CLEARINGS.board, within = (room: { readonly across: number; readonly ahead: readonly [number, number] }): boolean => Math.abs(across) < room.across && ahead > room.ahead[0] && ahead < room.ahead[1];
  return crownOf(name) > 0 && within(trees) || CLEARINGS.shrubs.some((kind) => name.startsWith(kind)) && within(shrubs);
}

export function clearPlants(track: Track, dress: Dress): Dress {
  const { plants, note } = dress, wide = Object.keys(PLANT_ROW).length, kept: number[] = [], board = beforeBoard(track), ruin = ruinPlace(track).invert(), at = new THREE.Vector3(), crowns = note.plants.map(crownOf), tops = note.plants.map((name) => sizeOf(CLEARINGS.tops, name));
  for (let row = 0; row < plants.length; row += wide) {
    const field = (name: keyof typeof PLANT_ROW): number => plants[row + PLANT_ROW[name]] ?? 0, x = field('x'), y = field('y'), z = field('z'), piece = field('piece'), crown = (crowns[piece] ?? 0) * field('scale');
    at.set(x, y, z).applyMatrix4(ruin);
    if (throughStone(at.x, at.z, crown) || inStation(x, y, z, crown, (tops[piece] ?? 0) * field('scale')) || beforeLetters(note.plants[piece] ?? '', ...board(x, z)) || onLookout(track, field('station'), x, z) || underDeck(track, x, y, z, crown)) continue;
    kept.push(row);
  }
  if (kept.length * wide === plants.length) return dress;
  const cleared = new Float32Array(kept.length * wide);
  kept.forEach((from, row) => cleared.set(plants.subarray(from, from + wide), row * wide));
  return { ...dress, plants: cleared };
}
