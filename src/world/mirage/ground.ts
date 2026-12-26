import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mod } from '../../../sim/math.ts';
import { COURSE_METRES, courseHeight, roadLift, STATION, WIDTH } from '../../../sim/mirage/course.ts';
import { PLATE_WAVE, tilePhase } from '../../../sim/mirage/world.ts';
import type { Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER, type PlanarReflection } from '../../render/reflection.ts';
import { seededRandom } from '../random.ts';
import { createRoadSurface, ROAD, roadPaint, type RoadRider, type RoadSurface, streakAsphalt } from '../road-material.ts';
import { surfaceMaps } from '../surfaces.ts';
import { takesLight } from './baked.ts';
import { forkClock } from './deck-skin.ts';
import { DRAW_ORDER } from './draw-order.ts';
import { finish, lampLit, roadGain, type MirageUniforms } from './finish.ts';
import { glslNumber, glslVector } from './glsl.ts';
import { LEAVING_LINE, leavingLines, type Leaving } from './old-lines.ts';
import { extrude, tileAt, type ProfilePoint } from './place.ts';
import { lendPaint, lendRoad } from './road-patch.ts';
import { FIRE_ON_ROAD, PAINT_WEAR_BODY, PAINT_WEAR_PARS, planRoadLine, PLATE_SHINE, plateWearPars, ROAD_HUE, ROAD_WEAR_BODY, ROAD_WEAR_PARS, ROAD_WEAR_VERTEX, ROAD_WET_BODY } from './road-wear.ts';
import { createTileField, type Tile } from './tiles.ts';

export const GROUND = {
  step: 2,
  edge: 12.5,
  lineLateral: 6.6,
  laneLateral: 2.3,
  lineWidth: 0.17,
  lineBolderByDay: 0.01,
  lineLift: 0.006,
  dash: [4.5, 12],
  farLine: { pixels: 1.25, join: [3, 8], lowest: 1 },
  bridge: { spread: [-8.8, -7, -4.6, -2.3, 0, 2.3, 4.6, 7, 8.8], short: 0.02 },
  paintColour: 0xd6d2c6,
  paintRoughness: 0.62,
  plateColumns: 10,
  plateMetres: 3.4,
  plateLift: 0.024,
  plateThickness: 0.022,
  plateGap: 0.02,
  plateJitter: 14,
  plateHideAfter: 90,
  plateLine: [0.484, 0.464, 0.407],
  plateBaked: 0x9a958c,
  plateEdge: [3.6, 1.5, 0.5],
  plateUnder: 0x1b1a1c,
  mirrorGain: 4.6,
  dayGain: { road: [1.04, 1.09, 1.02], paint: [0.72, 0.71, 0.72] },
  lampGain: { road: [1.4, 1.34, 1.32], paint: [1.25, 1.18, 1.12] },
} as const;

export const ROAD_SPREAD = [-GROUND.edge, -11, -WIDTH.road, -7, -4.6, -2.3, 0, 2.3, 4.6, 7, WIDTH.road, 11, GROUND.edge] as const;

const laid = new THREE.Color(ROAD.tint), litAs = new THREE.Color(GROUND.plateBaked);
const { lineWidth, lineBolderByDay, dash, farLine } = GROUND;
export const DASH_END = { edge: 0, start: -1, end: 1, middle: 2 } as const;
export const LINE_VERTEX = {
  declare: 'attribute vec3 aBolder;\nuniform float uTurn;\nuniform float uTall;\nvarying float vPaintKept;',
  body: `float paintAway = max(-(modelViewMatrix * vec4(transformed, 1.0)).z, 0.0), paintPixel = paintAway * 2.0 / max(projectionMatrix[1][1] * uTall, 0.001);
float paintGrown = max(1.0, paintPixel * ${glslNumber(farLine.pixels / lineWidth)}), paintLow = max(abs(cameraPosition.y - (modelMatrix * vec4(transformed, 1.0)).y), ${glslNumber(farLine.lowest)});
float paintJoin = smoothstep(${farLine.join.map(glslNumber).join(', ')}, paintPixel * paintAway / paintLow) * min(abs(uv.y), 1.0), paintEnd = abs(uv.y) < 1.5 ? uv.y : 0.0;
vec2 paintSide = aBolder.xz * ((uv.x - 0.5) * ${glslNumber(4 / lineBolderByDay)});
transformed.xz += aBolder.xz * (1.0 - uTurn + (paintGrown - 1.0) * ${glslNumber(lineWidth / lineBolderByDay)});
transformed += vec3(-paintSide.y, aBolder.y, paintSide.x) * (paintEnd * paintJoin * ${glslNumber((dash[1] - dash[0]) / 2)});
vPaintKept = ${glslNumber(dash[0])} / ((${glslNumber(dash[0])} + ${glslNumber(dash[1] - dash[0])} * paintJoin) * paintGrown);`,
} as const;
export const PLATE_SHADE = [laid.r / litAs.r, laid.g / litAs.g, laid.b / litAs.b] as const;

export interface GroundView {
  readonly group: THREE.Group;
  readonly road: RoadSurface;
  readonly overlays: THREE.Object3D[];
  readonly glowing: THREE.Object3D[];
  update(station: number, wetness: number, car: RoadRider): void;
}

const riding = (laterals: readonly number[], lift: number) => (station: number): ProfilePoint[] =>
  laterals.map((lateral) => ({ lateral, y: courseHeight(mod(station, COURSE_METRES), lateral, 0) - roadLift(mod(station, COURSE_METRES)) + lift }));

export interface Stripe {
  readonly start: number;
  readonly end: number;
  readonly lateral: number;
  readonly step: number;
  readonly back: number;
  readonly dash: boolean;
  readonly cut?: readonly [boolean, boolean];
}

export function layStripe(track: Track, { start, end, lateral, step, back, dash: broken, cut = [false, false] }: Stripe, leaving: (station: number, lateral: number) => Leaving): THREE.BufferGeometry {
  const made = extrude(track, start, end, step, riding([lateral - GROUND.lineWidth / 2, lateral + GROUND.lineWidth / 2], GROUND.lineLift));
  markStations(made, 1, back);
  const place = made.getAttribute('uv'), edge = made.getAttribute('position'), rows = place.count / 2, bolder: number[] = [];
  made.setAttribute('aLeaves', new THREE.Float32BufferAttribute(Array.from({ length: place.count }, (_, i) => leaving(place.getY(i) - back, lateral)).flat(), 2));
  for (let i = 0; i < place.count; i++) {
    const side = i % 2, left = i - side, grown = (side - 0.5) * GROUND.lineBolderByDay / GROUND.lineWidth;
    const ahead = left + 2 < place.count ? left + 2 : left, behind = left > 1 ? left - 2 : left, run = Math.hypot(edge.getX(ahead) - edge.getX(behind), edge.getZ(ahead) - edge.getZ(behind));
    place.setXY(i, side, !broken ? DASH_END.edge : i < 2 && !cut[0] ? DASH_END.start : i < (rows - 1) * 2 || cut[1] ? DASH_END.middle : DASH_END.end);
    bolder.push((edge.getX(left + 1) - edge.getX(left)) * grown, (edge.getY(ahead) - edge.getY(behind)) / run, (edge.getZ(left + 1) - edge.getZ(left)) * grown);
  }
  made.setAttribute('aBolder', new THREE.Float32BufferAttribute(bolder, 3));
  return made;
}

function markStations(geometry: THREE.BufferGeometry, scale: number, back: number): void {
  const uv = geometry.getAttribute('uv');
  geometry.setAttribute('aStation', new THREE.Float32BufferAttribute(Array.from({ length: uv.count }, (_, i) => [uv.getY(i) * scale - back, uv.getY(i) * scale - back]).flat(), 2));
}

function keepHue<T extends THREE.MeshStandardMaterial>(material: T): T {
  const dress = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    dress.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `${ROAD_HUE}\n#include <opaque_fragment>`);
  };
  return material;
}

function fadesWithFork<T extends THREE.MeshStandardMaterial>(material: T, shared: MirageUniforms): T {
  const dress = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    dress.call(material, shader, renderer);
    shader.uniforms['uFork'] = forkClock(shared).uStation;
  };
  return material;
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
  const road = createRoadSurface(reflection, WIDTH.road / 2, WIDTH.road, GROUND.mirrorGain, false, true), line = planRoadLine(track);
  road.tarSeal.value = 0;
  const { bridge } = GROUND, decks = [[STATION.rampFrom, STATION.rampTo - bridge.short], [STATION.spanFrom, STATION.shoreFrom]] as const;
  const strip = (start: number, end: number, laterals: readonly number[], back: number): THREE.BufferGeometry => {
    const made = extrude(track, start, end, GROUND.step, riding(laterals, 0)), uv = made.getAttribute('uv'), raced: number[] = [];
    for (let i = 0; i < uv.count; i += laterals.length) {
      const station = uv.getY(i), best = line(station);
      laterals.forEach((lateral, k) => {
        raced.push(lateral - best.lateral, best.load);
        uv.setXY(i + k, lateral / ROAD.tileMetres, station / ROAD.tileMetres);
      });
    }
    made.setAttribute('aRaceLine', new THREE.Float32BufferAttribute(raced, 2));
    markStations(made, ROAD.tileMetres, back);
    return made;
  };
  const surface = mergeGeometries([strip(from, to, ROAD_SPREAD, track.length), ...decks.map(([start, end]) => strip(start, end - bridge.short, bridge.spread, 0))]);
  const tunnel = [STATION.tunnelFrom, STATION.tunnelTo] as const;
  const tarmac = lendRoad(track, takesLight(new THREE.Mesh(surface, keepHue(lampLit(road.material, shared, 'road', tunnel, GROUND.dayGain.road, '', { pars: ROAD_WEAR_PARS, body: `${ROAD_WEAR_BODY}\n${ROAD_WET_BODY}\n${FIRE_ON_ROAD}`, vertex: ROAD_WEAR_VERTEX }, GROUND.lampGain.road))), { key: 'road' }));
  tarmac.receiveShadow = true;
  tarmac.layers.set(UNREFLECTED_LAYER);
  group.add(tarmac);

  const stripes: THREE.BufferGeometry[] = [], leaving = leavingLines(track);
  const paint = (start: number, end: number, lateral: number, step: number, back: number): void => {
    stripes.push(layStripe(track, { start, end, lateral, step, back, dash: Math.abs(lateral) !== GROUND.lineLateral }, leaving));
  };
  for (const side of [-1, 1]) {
    paint(from, to, side * GROUND.lineLateral, GROUND.step, track.length);
    for (let station = from; station < to; station += GROUND.dash[1]) paint(station, station + GROUND.dash[0], side * GROUND.laneLateral, GROUND.dash[0] / 2, track.length);
    for (const [start, end] of decks) {
      paint(start, end - bridge.short, side * GROUND.lineLateral, GROUND.step, 0);
      for (let station = start + 1; station < end - GROUND.dash[0]; station += GROUND.dash[1]) paint(station, station + GROUND.dash[0], side * GROUND.laneLateral, GROUND.dash[0] / 2, 0);
    }
  }
  const lines = lendPaint(track, takesLight(new THREE.Mesh(mergeGeometries(stripes), fadesWithFork(lampLit(roadPaint(GROUND.paintColour, GROUND.paintRoughness, { reflection, wetness: road.wetness, gain: GROUND.mirrorGain, rush: road.rush }), shared, 'paint', tunnel, GROUND.dayGain.paint, '', { pars: `varying float vPaintKept;\n${LEAVING_LINE.declare}\n${PAINT_WEAR_PARS}`, body: `${PAINT_WEAR_BODY}\ndiffuseColor.a *= vPaintKept;\n${LEAVING_LINE.body}\n${FIRE_ON_ROAD}`, vertex: { declare: `${LINE_VERTEX.declare}\n${LEAVING_LINE.vertex.declare}`, body: `${LINE_VERTEX.body}\n${LEAVING_LINE.vertex.body}` } }, GROUND.lampGain.paint), shared)), { key: 'paint' }));
  lines.receiveShadow = true;
  lines.renderOrder = DRAW_ORDER.roadPaint;
  lines.layers.set(UNREFLECTED_LAYER);
  group.add(lines);

  const half = GROUND.lineWidth / 2;
  const top = finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('asphalt', 1 / ROAD.tileMetres), color: GROUND.plateBaked, roughness: 1 }), shared, 'plate-top', {
    plates: true, declare: plateWearPars(track.length), lit: PLATE_SHINE,
    fragment: `diffuseColor.rgb *= ${glslVector(PLATE_SHADE)} * ${roadGain(GROUND.dayGain.road, GROUND.lampGain.road)};
${ROAD_WEAR_BODY}
vec2 platePlace = vMapUv * ${ROAD.tileMetres.toFixed(1)};
float plateSoft = max(fwidth(platePlace.x), 0.004);
float plateLine = 1.0 - smoothstep(${half} - plateSoft, ${half} + plateSoft, min(abs(abs(platePlace.x) - ${GROUND.lineLateral}), abs(abs(platePlace.x) - ${GROUND.laneLateral}) + step(${GROUND.dash[0]}, mod(platePlace.y - ${(from - track.length).toFixed(2)}, ${GROUND.dash[1].toFixed(1)}))));
diffuseColor.rgb = mix(diffuseColor.rgb, ${glslVector(GROUND.plateLine)}, plateLine * 0.9);`,
  });
  streakAsphalt(top, road.rush);
  const plates = createTileField(planPlates(track), [top, new THREE.MeshStandardMaterial({ color: GROUND.plateUnder, roughness: 0.5, metalness: 0.3 }), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...GROUND.plateEdge) })], 'peel');
  plates.mesh.receiveShadow = true;
  plates.mesh.layers.set(UNREFLECTED_LAYER);
  group.add(plates.mesh);

  return {
    group, road, overlays: [lines], glowing: [],
    update(station, wetness, car) {
      plates.mesh.visible = station < PLATE_WAVE.trigger + GROUND.plateHideAfter || station >= PLATE_WAVE.until;
      plates.update((tile) => tilePhase(PLATE_WAVE, station, tile.station, tile.delay));
      road.wetness.value = wetness;
      road.follow(car);
    },
  };
}
