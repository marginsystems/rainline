import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mod } from '../../../sim/math.ts';
import { COURSE_METRES, courseHeight, roadLift, STATION, WIDTH } from '../../../sim/mirage/course.ts';
import { PLATE_WAVE, tilePhase } from '../../../sim/mirage/world.ts';
import type { Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER, type PlanarReflection } from '../../render/reflection.ts';
import { seededRandom } from '../random.ts';
import { createRoadSurface, ROAD, roadPaint, type RoadSurface } from '../road-material.ts';
import { surfaceMaps } from '../surfaces.ts';
import { takesLight } from './baked.ts';
import { finish, lampLit, type MirageUniforms } from './finish.ts';
import { extrude, tileAt, type ProfilePoint } from './place.ts';
import { ROAD_WEAR_BODY, ROAD_WEAR_PARS } from './road-wear.ts';
import { createTileField, type Tile } from './tiles.ts';

export const GROUND = {
  step: 2,
  edge: 12.5,
  lineLateral: 8.9,
  lineWidth: 0.28,
  lineLift: 0.006,
  dash: [4.5, 12],
  bridge: { spread: [-8.8, -7, -4.6, -2.3, 0, 2.3, 4.6, 7, 8.8], edge: 8.3, lanes: [-4.15, 0, 4.15], short: 0.02 },
  paintColour: 0xd6d2c6,
  paintRoughness: 0.62,
  paintAtNight: 0.42,
  plateColumns: 10,
  plateMetres: 3.4,
  plateLift: 0.024,
  plateThickness: 0.022,
  plateGap: 0.02,
  plateJitter: 14,
  plateHideAfter: 90,
  plateTint: 0x9a958c,
  plateEdge: [3.6, 1.5, 0.5],
  plateUnder: 0x1b1a1c,
  mirrorGain: 4.6,
  dayGain: { road: [1, 1.11, 1.08], paint: [0.72, 0.72, 0.72] },
} as const;

export interface GroundView {
  readonly group: THREE.Group;
  readonly road: RoadSurface;
  readonly overlays: THREE.Object3D[];
  readonly glowing: THREE.Object3D[];
  update(station: number, wetness: number): void;
}

const riding = (laterals: readonly number[], lift: number) => (station: number): ProfilePoint[] =>
  laterals.map((lateral) => ({ lateral, y: courseHeight(mod(station, COURSE_METRES), lateral, 0) - roadLift(mod(station, COURSE_METRES)) + lift }));

function markStations(geometry: THREE.BufferGeometry, scale: number, back: number): void {
  const uv = geometry.getAttribute('uv');
  geometry.setAttribute('aStation', new THREE.Float32BufferAttribute(Array.from({ length: uv.count }, (_, i) => [uv.getY(i) * scale - back, uv.getY(i) * scale - back]).flat(), 2));
}

function planPlates(track: Track): Tile[] {
  const random = seededRandom(77), tiles: Tile[] = [];
  const rows = Math.round((STATION.plateTo - STATION.plateFrom) / GROUND.plateMetres), length = (STATION.plateTo - STATION.plateFrom) / rows;
  const width = GROUND.edge * 2 / GROUND.plateColumns;
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < GROUND.plateColumns; column++) {
      const lateral = -GROUND.edge + (column + 0.5) * width, station = STATION.plateFrom + (row + 0.5) * length;
      tiles.push(tileAt(track, {
        station, lateral, y: GROUND.plateLift, size: [width - GROUND.plateGap, GROUND.plateThickness, length - GROUND.plateGap],
        delay: random() * GROUND.plateJitter + (1 - Math.abs(lateral) / GROUND.edge) * 6, seed: random(), side: lateral < 0 ? -1 : 1,
        place: [lateral - width / 2, station - length / 2, width, length],
      }));
    }
  }
  return tiles;
}

export function buildGround(track: Track, reflection: PlanarReflection, shared: MirageUniforms): GroundView {
  const group = new THREE.Group();
  const from = STATION.shoreFrom, to = STATION.rampFrom + track.length;
  const road = createRoadSurface(reflection, WIDTH.road / 2, WIDTH.road, GROUND.mirrorGain);
  road.tarSeal.value = 0;
  const spread = [-GROUND.edge, -11, -WIDTH.road, -7, -4.6, -2.3, 0, 2.3, 4.6, 7, WIDTH.road, 11, GROUND.edge];
  const { bridge } = GROUND, decks = [[STATION.rampFrom, STATION.rampTo - bridge.short], [STATION.spanFrom, STATION.shoreFrom]] as const;
  const strip = (start: number, end: number, laterals: readonly number[], back: number): THREE.BufferGeometry => {
    const made = extrude(track, start, end, GROUND.step, riding(laterals, 0)), uv = made.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (laterals[i % laterals.length] ?? 0) / ROAD.tileMetres, uv.getY(i) / ROAD.tileMetres);
    markStations(made, ROAD.tileMetres, back);
    return made;
  };
  const surface = mergeGeometries([strip(from, to, spread, track.length), ...decks.map(([start, end]) => strip(start, end - bridge.short, bridge.spread, 0))]);
  const tunnel = [STATION.tunnelFrom, STATION.tunnelTo] as const;
  const tarmac = takesLight(new THREE.Mesh(surface, lampLit(road.material, shared, 'road', tunnel, GROUND.dayGain.road, '', { pars: ROAD_WEAR_PARS, body: ROAD_WEAR_BODY })), { key: 'road' });
  tarmac.receiveShadow = true;
  tarmac.layers.set(UNREFLECTED_LAYER);
  group.add(tarmac);

  const stripes: THREE.BufferGeometry[] = [];
  const paint = (start: number, end: number, lateral: number, step: number, back: number): void => {
    const made = extrude(track, start, end, step, riding([lateral - GROUND.lineWidth / 2, lateral + GROUND.lineWidth / 2], GROUND.lineLift));
    markStations(made, 1, back);
    stripes.push(made);
  };
  for (const side of [-1, 1]) paint(from, to, side * GROUND.lineLateral, GROUND.step, track.length);
  for (let station = from; station < to; station += GROUND.dash[1]) paint(station, station + GROUND.dash[0], 0, GROUND.dash[0] / 2, track.length);
  for (const [start, end] of decks) {
    for (const side of [-1, 1]) paint(start, end - bridge.short, side * bridge.edge, GROUND.step, 0);
    for (const lane of bridge.lanes) for (let station = start + 1; station < end - GROUND.dash[0]; station += GROUND.dash[1]) paint(station, station + GROUND.dash[0], lane, GROUND.dash[0] / 2, 0);
  }
  for (const stripe of stripes) {
    const place = stripe.getAttribute('uv');
    for (let i = 0; i < place.count; i++) place.setX(i, i % 2);
  }
  const lines = takesLight(new THREE.Mesh(mergeGeometries(stripes), lampLit(roadPaint(GROUND.paintColour, GROUND.paintRoughness), shared, 'paint', tunnel, GROUND.dayGain.paint, '', { pars: '', body: `diffuseColor.rgb *= mix(1.0, ${GROUND.paintAtNight}, uTurn);` })), { key: 'paint' });
  lines.receiveShadow = true;
  lines.layers.set(UNREFLECTED_LAYER);
  group.add(lines);

  const half = GROUND.lineWidth / 2;
  const top = finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('asphalt', 1 / ROAD.tileMetres), color: GROUND.plateTint, roughness: 1 }), shared, 'plate-top', {
    plates: true,
    fragment: `vec2 platePlace = vMapUv * ${ROAD.tileMetres.toFixed(1)};
float plateSoft = max(fwidth(platePlace.x), 0.004);
float plateLine = 1.0 - smoothstep(${half} - plateSoft, ${half} + plateSoft, min(abs(abs(platePlace.x) - ${GROUND.lineLateral}), abs(platePlace.x) + step(${GROUND.dash[0]}, mod(platePlace.y - ${(from - track.length).toFixed(2)}, ${GROUND.dash[1].toFixed(1)}))));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.6, 0.54), plateLine * 0.9);`,
  });
  const plates = createTileField(planPlates(track), [top, new THREE.MeshStandardMaterial({ color: GROUND.plateUnder, roughness: 0.5, metalness: 0.3 }), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...GROUND.plateEdge) })], 'peel');
  plates.mesh.receiveShadow = true;
  plates.mesh.layers.set(UNREFLECTED_LAYER);
  group.add(plates.mesh);

  return {
    group, road, overlays: [lines], glowing: [],
    update(station, wetness) {
      plates.mesh.visible = station < PLATE_WAVE.trigger + GROUND.plateHideAfter || station >= PLATE_WAVE.until;
      plates.update((tile) => tilePhase(PLATE_WAVE, station, tile.station, tile.delay));
      road.wetness.value = wetness;
    },
  };
}
