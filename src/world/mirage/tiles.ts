import * as THREE from 'three';
import { clamp, smoothstep } from '../../../sim/math.ts';

export interface Tile {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly lean: number;
  readonly pitch: number;
  readonly size: readonly [number, number, number];
  readonly station: number;
  readonly delay: number;
  readonly place: readonly [number, number, number, number];
  readonly side: number;
  readonly seed: number;
  readonly motion?: TileMotion;
}

export type TileMotion = 'flip' | 'fold' | 'peel' | 'rise' | 'raise' | 'lower' | 'lift' | 'sink' | 'grow' | 'pulse';

export const MOTION = {
  flipPop: 0.62,
  flipShrink: 0.08,
  flipSpread: [0.8, 0.4],
  foldLift: 4.2,
  foldDrift: 7,
  foldTurn: 2.7,
  foldPitch: 1.6,
  foldSpread: 0.5,
  peelLift: 0.85,
  peelTurn: 2.4,
  peelSink: 1.9,
  peelDrift: 0.9,
  peelPitch: 1.1,
  peelSpread: 0.4,
  peelInward: 0.3,
  liftMetres: 24,
  liftShrinkFrom: 0.72,
  sinkMetres: 9,
  sinkTurn: 0.5,
  sinkSpread: [0.7, 0.6],
  riseReach: 17,
  riseHeight: 7,
  riseTurn: 1.5,
  risePitch: 2,
  riseGrow: 1.6,
  riseSpread: 0.4,
  riseAbove: 0.4,
  riseBelow: 0.7,
  raiseMetres: 10,
  raiseGrow: 24,
  lowerMetres: 12,
  lowerGrow: 2.5,
  overshoot: 1.25,
  gone: 0.0001,
} as const;

export interface TilePose {
  across: number;
  up: number;
  lift: number;
  roll: number;
  pitch: number;
  scale: number;
  width: number;
}

export function overshoot(share: number): number {
  const back = share - 1;
  return 1 + back * back * ((MOTION.overshoot + 1) * back + MOTION.overshoot);
}

export function poseTile(motion: TileMotion, phase: number, tile: Pick<Tile, 'side' | 'seed'>, into: TilePose): TilePose {
  into.across = into.up = into.lift = into.roll = into.pitch = 0;
  into.scale = into.width = 1;
  if (motion === 'flip') {
    const turn = smoothstep(0, 1, phase);
    into.roll = Math.PI * turn * tile.side;
    into.up = Math.sin(Math.PI * turn) * MOTION.flipPop * (MOTION.flipSpread[0] + MOTION.flipSpread[1] * tile.seed);
    into.scale = 1 - Math.sin(Math.PI * turn) * MOTION.flipShrink;
  } else if (motion === 'fold') {
    const away = phase * phase;
    into.up = Math.sin(phase * Math.PI * 0.5) * MOTION.foldLift * (MOTION.foldSpread + tile.seed);
    into.across = away * MOTION.foldDrift * tile.side;
    into.roll = -phase * MOTION.foldTurn * tile.side;
    into.pitch = (tile.seed - 0.5) * phase * MOTION.foldPitch;
    into.scale = Math.max(MOTION.gone, 1 - away * phase);
  } else if (motion === 'peel') {
    const away = phase * phase;
    into.up = Math.sin(phase * Math.PI) * MOTION.peelLift * (MOTION.peelSpread + tile.seed) - away * phase * MOTION.peelSink;
    into.across = away * tile.side * MOTION.peelDrift;
    into.roll = -phase * MOTION.peelTurn * (tile.seed > MOTION.peelInward ? tile.side : -tile.side);
    into.pitch = (tile.seed - 0.5) * phase * MOTION.peelPitch;
    into.scale = Math.max(MOTION.gone, 1 - away * phase);
  } else if (motion === 'lift') {
    into.up = phase * phase * MOTION.liftMetres;
    into.scale = Math.max(MOTION.gone, 1 - smoothstep(MOTION.liftShrinkFrom, 1, phase));
  } else if (motion === 'sink') {
    into.up = -phase * phase * MOTION.sinkMetres * (MOTION.sinkSpread[0] + tile.seed * MOTION.sinkSpread[1]);
    into.roll = phase * phase * MOTION.sinkTurn * tile.side * tile.seed;
    into.scale = Math.max(MOTION.gone, 1 - phase * phase * phase);
  } else if (motion === 'rise') {
    const near = overshoot(phase), far = 1 - near;
    into.across = far * MOTION.riseReach * tile.side * (MOTION.riseSpread + tile.seed);
    into.up = far * MOTION.riseHeight * (tile.seed > MOTION.riseAbove ? 1 : -MOTION.riseBelow);
    into.roll = far * MOTION.riseTurn * tile.side;
    into.pitch = far * (tile.seed - 0.5) * MOTION.risePitch;
    into.scale = Math.max(MOTION.gone, clamp(phase * MOTION.riseGrow, 0, 1));
  } else if (motion === 'raise' || motion === 'lower') {
    const left = 1 - phase, [metres, grow] = motion === 'raise' ? [-MOTION.raiseMetres, MOTION.raiseGrow] : [MOTION.lowerMetres, MOTION.lowerGrow];
    into.lift = metres * left * left * left;
    into.scale = Math.max(MOTION.gone, clamp(phase * grow, 0, 1));
  } else if (motion === 'grow') {
    into.scale = Math.max(MOTION.gone, phase);
  } else {
    into.width = Math.max(MOTION.gone, Math.sin(Math.PI * phase));
    into.scale = phase <= 0 || phase >= 1 ? MOTION.gone : 1;
  }
  return into;
}

export function plateGeometry(): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const index = box.getIndex();
  if (!index) return box;
  const faces = Array.from({ length: 6 }, (_, face) => Array.from({ length: 6 }, (_, k) => index.getX(face * 6 + k)));
  box.clearGroups();
  box.setIndex([2, 3, 0, 1, 4, 5].flatMap((face) => faces[face] ?? []));
  box.addGroup(0, 6, 0);
  box.addGroup(6, 6, 1);
  box.addGroup(12, 24, 2);
  return box;
}

export interface TileField {
  readonly mesh: THREE.InstancedMesh;
  update(phaseOf: (tile: Tile) => number): void;
}

export function together(parts: readonly Tile[]): Tile[] {
  const [first] = parts;
  return first ? parts.map((part) => ({ ...part, station: first.station, delay: first.delay, seed: first.seed })) : [];
}

const UP = new THREE.Vector3(0, 1, 0), ALONG = new THREE.Vector3(0, 0, 1), ACROSS = new THREE.Vector3(1, 0, 0);

export function createTileField(tiles: readonly Tile[], material: THREE.Material | THREE.Material[], motion: TileMotion, geometry: THREE.BufferGeometry = plateGeometry()): TileField {
  const places = new Float32Array(tiles.length * 4), stations = new Float32Array(tiles.length * 2);
  tiles.forEach((tile, i) => {
    places.set(tile.place, i * 4);
    stations.set([tile.station, tile.station + tile.delay], i * 2);
  });
  geometry.setAttribute('aPlace', new THREE.InstancedBufferAttribute(places, 4));
  geometry.setAttribute('aStation', new THREE.InstancedBufferAttribute(stations, 2));
  const mesh = new THREE.InstancedMesh(geometry, material, tiles.length);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  const bases = tiles.map((tile) => new THREE.Quaternion().setFromAxisAngle(UP, tile.yaw).multiply(new THREE.Quaternion().setFromAxisAngle(ACROSS, tile.pitch)).multiply(new THREE.Quaternion().setFromAxisAngle(ALONG, tile.lean)));
  const shown = new Float64Array(tiles.length).fill(-1);
  const pose: TilePose = { across: 0, up: 0, lift: 0, roll: 0, pitch: 0, scale: 1, width: 1 };
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), rotation = new THREE.Quaternion(), turn = new THREE.Quaternion(), scale = new THREE.Vector3();

  return {
    mesh,
    update(phaseOf) {
      let changed = false;
      for (let i = 0; i < tiles.length; i++) {
        const tile = tiles[i], base = bases[i];
        if (!tile || !base) continue;
        const phase = phaseOf(tile);
        if (phase === shown[i]) continue;
        shown[i] = phase;
        changed = true;
        poseTile(tile.motion ?? motion, phase, tile, pose);
        rotation.copy(base).multiply(turn.setFromAxisAngle(ALONG, pose.roll)).multiply(turn.setFromAxisAngle(ACROSS, pose.pitch));
        position.set(pose.across, pose.up, 0).applyQuaternion(base);
        position.x += tile.x;
        position.y += tile.y + pose.lift;
        position.z += tile.z;
        scale.set(tile.size[0] * pose.scale * pose.width, tile.size[1] * pose.scale, tile.size[2] * pose.scale);
        mesh.setMatrixAt(i, matrix.compose(position, rotation, scale));
      }
      if (changed) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
