import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sampleAt, type Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER, type PlanarReflection } from '../../render/reflection.ts';
import { createRoadSurface, ROAD, roadPaint, type RoadSurface } from '../road-material.ts';
import { surfaceMaps } from '../surfaces.ts';
import { stations, type Span } from './plan.ts';
import { beside, boxes, ribbon, wholeLap, type BoxPlacement } from './ribbon.ts';

export const HIGHWAY = {
  pavedBeyondWall: -0.05,
  overlayHeight: 0.005,
  mirrorGain: 0.5,
  white: 0xb4b5b0,
  yellow: 0xb08a1c,
  paintRoughness: 0.55,
  lineWidth: 0.15,
  edgeLineInset: 0.35,
  centreGap: 0.14,
  laneLineAt: 4.6,
  dashMetres: 3,
  dashEveryMetres: 12,
  railLow: 0.46,
  railHeight: 0.345,
  railColour: 0xaeb3b4,
  postEveryMetres: 4,
  postSize: [0.11, 0.82, 0.15],
  postBehind: 0.1,
  postStartMetres: 1,
  railStep: 4,
  railVScale: 0.42,
  railUScale: 0.9,
  railMetalness: 0.58,
  railRoughness: 0.82,
  railNormalScale: 0.34,
  fastenerInset: 0.017,
  fastenerHeight: 0.165,
  fastenerSize: [0.024, 0.034, 0.036],
  fastenerColour: 0x858984,
  fastenerRoughness: 0.52,
  fastenerMetalness: 0.68,
  reflectorInset: 0.01,
  reflectorHeight: 0.1,
  reflectorSize: [0.055, 0.066, 0.09],
  reflectorColour: 0xb18753,
  reflectorRoughness: 0.35,
  reflectorClearcoat: 0.42,
  reflectorEveryPosts: 4,
} as const;

const RAIL_PROFILE: readonly (readonly [number, number])[] = [
  [0.03, -0.012], [0.045, 0], [0.027, 0.015], [-0.031, 0.059],
  [-0.043, 0.073], [-0.043, 0.101], [-0.029, 0.119], [0.021, 0.15],
  [0.03, 0.164], [0.021, 0.179], [-0.029, 0.212], [-0.043, 0.229],
  [-0.043, 0.258], [-0.031, 0.273], [0.027, 0.317], [0.045, 0.333], [0.03, HIGHWAY.railHeight],
];

export interface HighwayRoad {
  readonly group: THREE.Group;
  readonly overlays: THREE.Object3D[];
  readonly road: RoadSurface;
}

const line = (track: Track, span: Span, centre: number): THREE.BufferGeometry => ribbon(track, span, 2, [
  { lateral: centre - HIGHWAY.lineWidth / 2, y: HIGHWAY.overlayHeight, u: 0 },
  { lateral: centre + HIGHWAY.lineWidth / 2, y: HIGHWAY.overlayHeight, u: 1 },
], 1);

export function buildHighwayRoad(track: Track, reflection: PlanarReflection): HighwayRoad {
  const group = new THREE.Group();
  const lap = wholeLap(track);
  const paved = track.wallOffset + HIGHWAY.pavedBeyondWall;
  const road = createRoadSurface(reflection, HIGHWAY.laneLineAt, track.halfWidth, HIGHWAY.mirrorGain);
  const surface = new THREE.Mesh(ribbon(track, lap, 2, [{ lateral: -paved, y: 0, u: -paved / ROAD.tileMetres }, { lateral: paved, y: 0, u: paved / ROAD.tileMetres }], 1 / ROAD.tileMetres), road.material);
  surface.name = 'Asphalt';
  surface.receiveShadow = true;
  surface.layers.set(UNREFLECTED_LAYER);
  group.add(surface);

  const edge = track.halfWidth - HIGHWAY.edgeLineInset;
  const dashes: THREE.BufferGeometry[] = [];
  const dashSamples = Math.round(HIGHWAY.dashMetres / track.spacing), everySamples = Math.round(HIGHWAY.dashEveryMetres / track.spacing);
  for (let from = 0; from + dashSamples < track.samples.length; from += everySamples) {
    const dash: Span = { section: 'coast', from, to: from + dashSamples };
    dashes.push(line(track, dash, HIGHWAY.laneLineAt), line(track, dash, -HIGHWAY.laneLineAt));
  }
  const white = new THREE.Mesh(mergeGeometries([line(track, lap, edge), line(track, lap, -edge), ...dashes]), roadPaint(HIGHWAY.white, HIGHWAY.paintRoughness));
  const yellow = new THREE.Mesh(mergeGeometries([line(track, lap, HIGHWAY.centreGap), line(track, lap, -HIGHWAY.centreGap)]), roadPaint(HIGHWAY.yellow, HIGHWAY.paintRoughness));
  white.name = 'WhitePaint';
  yellow.name = 'YellowPaint';
  for (const marking of [white, yellow]) {
    marking.receiveShadow = true;
    group.add(marking);
  }
  return { group, overlays: [white, yellow], road };
}

export function buildGuardrails(track: Track, spans: readonly Span[]): THREE.Group {
  const group = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({
    ...surfaceMaps('guardrail'), color: HIGHWAY.railColour, metalness: HIGHWAY.railMetalness, roughness: HIGHWAY.railRoughness,
    normalScale: new THREE.Vector2(HIGHWAY.railNormalScale, HIGHWAY.railNormalScale), side: THREE.DoubleSide,
  });
  const fastener = new THREE.MeshStandardMaterial({ color: HIGHWAY.fastenerColour, roughness: HIGHWAY.fastenerRoughness, metalness: HIGHWAY.fastenerMetalness });
  const reflector = new THREE.MeshPhysicalMaterial({ color: HIGHWAY.reflectorColour, roughness: HIGHWAY.reflectorRoughness, clearcoat: HIGHWAY.reflectorClearcoat });
  const rails: THREE.BufferGeometry[] = [];
  const posts: BoxPlacement[] = [];
  const fasteners: BoxPlacement[] = [];
  const reflectors: BoxPlacement[] = [];
  for (const span of spans) {
    for (const side of [-1, 1]) {
      rails.push(ribbon(track, span, HIGHWAY.railStep, RAIL_PROFILE.map(([offset, height]) => ({
        lateral: side * (track.wallOffset + offset), y: HIGHWAY.railLow + height, u: height * HIGHWAY.railUScale,
      })), HIGHWAY.railVScale));
      for (const [i, index] of stations(track, span, HIGHWAY.postEveryMetres, HIGHWAY.postStartMetres).entries()) {
        const sample = sampleAt(track, index);
        posts.push(beside(sample, side * (track.wallOffset + HIGHWAY.postBehind), HIGHWAY.postSize[1] / 2, HIGHWAY.postSize));
        fasteners.push(beside(sample, side * (track.wallOffset + HIGHWAY.fastenerInset), HIGHWAY.railLow + HIGHWAY.fastenerHeight, HIGHWAY.fastenerSize));
        if (i % HIGHWAY.reflectorEveryPosts === 0) reflectors.push(beside(sample, side * (track.wallOffset - HIGHWAY.reflectorInset), HIGHWAY.railLow + HIGHWAY.reflectorHeight, HIGHWAY.reflectorSize));
      }
    }
  }
  const rail = new THREE.Mesh(mergeGeometries(rails), metal);
  rail.name = 'Guardrail';
  rail.castShadow = true;
  rail.receiveShadow = true;
  const uprights = boxes(posts, metal);
  uprights.castShadow = true;
  group.add(rail, uprights, boxes(fasteners, fastener), boxes(reflectors, reflector));
  return group;
}
