import * as THREE from 'three';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { between, seededRandom, type Random } from '../random.ts';
import { mirageAssets } from './assets.ts';
import { finish, SLIM, type MirageUniforms } from './finish.ts';
import { glslNumber as number } from './glsl.ts';
import { coarseLocator, LAND } from './ground-plan.ts';
import { HARBOUR, harbourPlace } from './harbour.ts';
import { buildLampPoints, type LampSpot } from './lamp-points.ts';
import { shapeOf } from './landmark-skin.ts';
import type { LandmarkMaker } from './landmarks.ts';
import { depthAt } from './water.ts';

type Span = readonly [number, number];
type Wave = readonly [size: number, pace: number, shift: number];
type Paint = readonly [number, number, number];

interface Water {
  readonly boats: number;
  readonly station: Span;
  readonly lateral: Span;
}

const WATERS: readonly Water[] = [
  { boats: 20, station: [1480, 1786], lateral: [26, 135] },
  { boats: 22, station: [1520, 1870], lateral: [-150, -26] },
  { boats: 36, station: [1850, 2430], lateral: [-215, -44] },
];
const PAINTS: readonly Paint[] = [[0.028, 0.085, 0.2], [0.36, 0.045, 0.026], [0.03, 0.17, 0.15], [0.62, 0.59, 0.5], [0.05, 0.2, 0.36], [0.05, 0.11, 0.06], [0.55, 0.3, 0.05]];

const SCALE: Span = [0.84, 1.2];

export const FLEET = {
  name: 'fishing-boat',
  part: 'Boat',
  seed: 8123,
  waters: WATERS,
  scale: SCALE,
  moored: { lateral: [31, 226], every: 6.4, share: 0.7, gap: 1.2, stern: 5.4, swing: 0.07 },
  floats: { metres: 3, around: 9, checks: 8 },
  apart: 18,
  road: 24,
  tries: 60,
  wind: { yaw: 0.75, swing: 0.5 },
  paints: PAINTS,
  bare: [0.6, 0.6, 0.6],
  rough: { hull: 0.5, glass: 0.07 },
  codes: { pole: 0.25, glass: 0.5, paint: 1, near: 0.05 },
  pole: 0.05,
  sway: { roll: [0.05, 0.93, 0], pitch: [0.022, 0.71, 2], heave: [0.09, 1.1, 4], key: [0.137, 0.291], spread: Math.PI * 12 },
  cabin: { lit: 0.5, glow: [1.5, 0.86, 0.36] },
  lamp: { share: 0.75, at: [0, 5.98, 1.35], colour: [2.5, 1.8, 1], metres: 4.6 },
} as const;

export interface FleetBoat {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly size: number;
  readonly paint: number;
  readonly lamp: boolean;
  readonly moored: boolean;
}

export function floats(shore: Uint8Array, x: number, z: number): boolean {
  const { metres, around, checks } = FLEET.floats;
  if (depthAt(shore, x, z) < metres) return false;
  return Array.from({ length: checks }, (_, i) => i / checks * Math.PI * 2).every((turn) => depthAt(shore, x + Math.cos(turn) * around, z + Math.sin(turn) * around) >= metres);
}

const outfit = (random: Random): Pick<FleetBoat, 'size' | 'paint' | 'lamp'> => ({ size: between(random, ...FLEET.scale), paint: Math.floor(random() * FLEET.paints.length), lamp: random() < FLEET.lamp.share });

function moorings(track: Track, random: Random): FleetBoat[] {
  const { yaw, place } = harbourPlace(track), { lateral: [from, to], every, share, gap, stern, swing } = FLEET.moored, front = HARBOUR.quay.back - HARBOUR.quay.deep / 2;
  return Array.from({ length: Math.floor((to - from) / every) + 1 }, (_, i) => {
    const boat = outfit(random), [x, z] = place(from + i * every, front - gap - stern * boat.size);
    return { ...boat, x, z, yaw: yaw + between(random, -swing, swing), moored: true };
  }).filter(() => random() < share);
}

export function planFleet(track: Track, shore: Uint8Array): FleetBoat[] {
  const random = seededRandom(FLEET.seed), locate = coarseLocator(track), fleet = moorings(track, random), at = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }, { yaw, swing } = FLEET.wind;
  const free = (x: number, z: number): boolean => floats(shore, x, z) && Math.abs(locate(x, z).lateral) >= FLEET.road && fleet.every((other) => Math.hypot(other.x - x, other.z - z) >= FLEET.apart);
  for (const { boats, station, lateral } of FLEET.waters) for (let left = boats, tries = boats * FLEET.tries; left > 0 && tries > 0; tries--) {
    frameAlong(track, between(random, ...station), at);
    const aside = between(random, ...lateral), x = at.x + at.nx * aside, z = at.z + at.nz * aside;
    if (!free(x, z)) continue;
    fleet.push({ ...outfit(random), x, z, yaw: yaw + between(random, -swing, swing), moored: false });
    left--;
  }
  return fleet;
}

const UP = new THREE.Vector3(0, 1, 0);

export const boatMatrix = ({ x, z, yaw, size }: FleetBoat): THREE.Matrix4 => new THREE.Matrix4().compose(new THREE.Vector3(x, LAND.seaLevel, z), new THREE.Quaternion().setFromAxisAngle(UP, yaw), new THREE.Vector3(size, size, size));

const { codes, sway, cabin, rough } = FLEET;

export interface Mast {
  readonly matrix: THREE.Matrix4;
  readonly key: number;
}

export function litMasts(fleet: readonly FleetBoat[]): Mast[] {
  const [across, along] = sway.key;
  return fleet.filter(({ lamp }) => lamp).map((boat) => ({ matrix: boatMatrix(boat), key: THREE.MathUtils.euclideanModulo(boat.x * across + boat.z * along, 1) }));
}

export function masthead({ matrix, key }: Mast, seconds: number, target: THREE.Vector3): THREE.Vector3 {
  const swing = ([size, pace, shift]: Wave): number => Math.sin(seconds * pace + key * sway.spread + shift) * size;
  const [x, y, z] = FLEET.lamp.at, roll = swing(sway.roll), pitch = swing(sway.pitch), high = y + x * roll;
  return target.set(x - y * roll, high - z * pitch + swing(sway.heave), z + high * pitch).applyMatrix4(matrix);
}

const lampSpots = (masts: readonly Mast[]): LampSpot[] => masts.map((mast) => {
  const { x, y, z } = masthead(mast, 0, new THREE.Vector3());
  return { at: [x, y, z], colour: FLEET.lamp.colour, metres: FLEET.lamp.metres };
});

const isPaint = `step(${number((codes.glass + codes.paint) / 2)}, _shade.a)`, isGlass = `step(${number((codes.pole + codes.glass) / 2)}, _shade.a) * (1.0 - ${isPaint})`;
const wave = ([size, pace, shift]: Wave): string => `sin(uTime * ${number(pace)} + boatKey * ${number(sway.spread)} + ${number(shift)}) * ${number(size)}`;

const VERTEX = {
  declare: 'attribute vec4 _shade;\nvarying vec3 vBoat;\nvarying float vPane;\nuniform float uTime;\nuniform float uTall;',
  body: `float boatKey = fract(dot(instanceMatrix[3].xz, vec2(${sway.key.map(number).join(', ')})));
vBoat = _shade.rgb * _shade.rgb * mix(vec3(1.0), instanceColor, ${isPaint});
vPane = ${isGlass} * mix(0.02, 1.0, step(boatKey, ${number(cabin.lit)}));
if (abs(_shade.a - ${number(codes.pole)}) < ${number(codes.near)}) {
  float poleAway = max(-(viewMatrix * vec4(vMirage, 1.0)).z, 0.0), polePixel = ${number(SLIM.pixels)} * poleAway / max(projectionMatrix[1][1] * uTall, 0.001);
  transformed += objectNormal * max(0.0, polePixel - ${number(FLEET.pole)});
}
float boatRoll = ${wave(sway.roll)}, boatPitch = ${wave(sway.pitch)};
transformed.xy += vec2(-transformed.y, transformed.x) * boatRoll;
transformed.yz += vec2(-transformed.z, transformed.y) * boatPitch;
transformed.y += ${wave(sway.heave)};`,
} as const;

const FRAGMENT = `diffuseColor.rgb = vBoat;
roughnessFactor = mix(roughnessFactor, ${number(rough.glass)}, step(0.01, vPane));
totalEmissiveRadiance += vec3(${cabin.glow.map(number).join(', ')}) * vPane * uTurn;`;

function fleetMesh(fleet: readonly FleetBoat[], shared: MirageUniforms): THREE.InstancedMesh {
  const material = finish(new THREE.MeshStandardMaterial({ roughness: rough.hull }), shared, FLEET.name, { family: 'fittings', probes: true, vertex: VERTEX, declare: 'varying vec3 vBoat;\nvarying float vPane;', fragment: FRAGMENT });
  const mesh = new THREE.InstancedMesh(shapeOf(mirageAssets().boat, FLEET.part), material, fleet.length), paint = new THREE.Color();
  fleet.forEach((boat, i) => {
    mesh.setMatrixAt(i, boatMatrix(boat));
    mesh.setColorAt(i, paint.setRGB(...(FLEET.paints[boat.paint] ?? FLEET.bare)));
  });
  mesh.name = FLEET.name;
  mesh.receiveShadow = true;
  mesh.layers.set(UNREFLECTED_LAYER);
  mesh.layers.enable(WATER_LAYER);
  mesh.computeBoundingSphere();
  return mesh;
}

export const buildFleet: LandmarkMaker = ({ track, shared, stage }) => {
  const group = new THREE.Group(), fleet = planFleet(track, mirageAssets().land.shore), masts = litMasts(fleet), lamps = buildLampPoints(lampSpots(masts)), head = new THREE.Vector3();
  group.name = 'fleet';
  group.add(fleetMesh(fleet, shared), lamps.points);
  return {
    group,
    overlays: [group],
    update({ station, night }) {
      group.visible = station < HARBOUR.hidden[0] || station > HARBOUR.hidden[1];
      if (!group.visible) return;
      const seconds = shared.uTime.value;
      lamps.update(night, seconds, stage.drawnSize().height);
      if (lamps.points.visible) masts.forEach((mast, i) => lamps.move(i, masthead(mast, seconds, head)));
    },
  };
};
