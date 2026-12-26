import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { smoothstep } from '../../../sim/math.ts';
import { STATION, WIDTH } from '../../../sim/mirage/course.ts';
import { lateLamps, nightPhase, nightShare } from '../../../sim/mirage/world.ts';
import { railOffset } from '../../../sim/relief.ts';
import { sampleAt, type Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER, WATER_LAYER, type PlanarReflection } from '../../render/reflection.ts';
import { UNITS } from '../../units.ts';
import { seededRandom } from '../random.ts';
import { surfaceMaps } from '../surfaces.ts';
import { CITY_PLAN, planCity } from './city.ts';
import { FACADE, facadeMaterial } from './facade.ts';
import { borrowsLight, givesLight, takesLight, WALL_FACES } from './baked.ts';
import { FOOTING, planFootings } from './footing.ts';
import { finish, LAMPS, type MirageUniforms } from './finish.ts';
import { mirageAssets } from './assets.ts';
import { buildPaperLanterns } from './paper-lanterns.ts';
import { buildParkedCars } from './parked.ts';
import { boxShape, partField, partMaterial, partMatrix, PARTS, roundShape } from './parts.ts';
import { extrude, tileAt, type ProfilePoint } from './place.ts';
import { planRetaining, RETAINING, retainingMaterial } from './retaining.ts';
import { buildShopfronts, streetSigns, wetCloth } from './shopfront.ts';
import { coneShape, planFurniture, STREET, streetMaterial } from './street.ts';
import { buildFlags } from './street-flags.ts';
import { streetSeats } from './street-seats.ts';
import { buildStreetTrees } from './street-trees.ts';
import { jumpBoardMaterial } from './jump-board.ts';
import { inBarrierGap, mayOpen, OPENINGS, stands } from './openings.ts';
import { roadSign, ROAD_SIGNS, shopSigns } from './signs.ts';
import { slotLamps, slotPool } from './slot-lamps.ts';
import type { Triple } from './solid.ts';
import { vergeHeight } from './ground-plan.ts';
import { createTileField, together, type Tile, type TileField, type TileMotion } from './tiles.ts';
import { CAST_LIT, CAST_VERTEX, castWear } from './weathering.ts';

export const NIGHT = {
  from: STATION.plateFrom - 22,
  barrierMetres: 3.9,
  barrier: { height: 0.86, thickness: 0.46, rail: 1.14 },
  strip: { colour: [1.35, 0.86, 0.45], height: 0.6, across: -0.236, wide: 0.03, tall: 0.05 },
  plazaTo: CITY_PLAN.street.to - 6,
  jitter: 34,
  beam: { from: 10, lateral: -19.5, y: 9.6, width: 1.5, depth: 1.7, metres: 5.8, every: 29 },
  bulb: { every: 11.6, size: 0.52, candela: 26, colour: [2.5, 1.95, 1.28], across: 1.2, below: 1.1 },
  lamp: { lateral: 13.27, height: 7.4, reach: 2.67, candela: 260, colour: [4.2, 2.9, 1.6] },
  quay: [0.72, 0.68, 0.62],
  metal: 0x2b3033,
  concrete: [0.74, 0.72, 0.69],
  gantries: [770, 868, 1066, 1236],
  streetLight: [1, 0.76, 0.52],
  dusk: { over: [0.28, 0.72], glass: [0.17, 0.165, 0.155] },
} as const;

export const RAIL_LAMPS = {
  name: 'rail-lamp-arms',
  parts: [
    { across: -0.41, up: 0.75, size: [0.08, 0.5, 0.36] },
    { across: -0.2, up: 0.75, size: [0.48, 0.1, 0.1] },
    { across: 0, up: 0.5, size: [0.09, 0.56, 0.09] },
    { across: 0, up: 0.27, size: [0.36, 0.12, 0.36] },
  ],
} as const;

export interface NightView {
  readonly group: THREE.Group;
  readonly glowing: THREE.Object3D[];
  update(station: number, visible: boolean): void;
}

export const duskLamps = (station: number): number => smoothstep(...NIGHT.dusk.over, nightShare(station));

const glow = (colour: Triple): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...colour) });

export function railLateral(track: Track, station: number, side: number): number {
  return side * ((track.relief ? railOffset(track, track.relief, station) : WIDTH.wall) + 0.28);
}

const CAST_WEAR = castWear({ from: NIGHT.from, every: NIGHT.barrierMetres }, { from: NIGHT.from + NIGHT.beam.from + NIGHT.beam.metres / 2, every: NIGHT.beam.metres });

const streetGlow = (gain: number, soften: number): string => `totalEmissiveRadiance += diffuseColor.rgb * vec3(${NIGHT.streetLight.join(', ')}) * ${gain.toFixed(2)} * exp(-max(vMirage.y - 1.0, 0.0) * ${soften.toFixed(3)});`;

function barrierTiles(track: Track): { readonly walls: Tile[]; readonly rails: Tile[]; readonly strips: Tile[] } {
  const random = seededRandom(52), walls: Tile[] = [], rails: Tile[] = [], strips: Tile[] = [], { barrier } = NIGHT;
  for (let station: number = NIGHT.from; station < STATION.rampFrom - 4; station += NIGHT.barrierMetres) for (const side of [-1, 1]) {
    const at = station + NIGHT.barrierMetres / 2, lateral = railLateral(track, at, side), seed = random(), delay = random() * NIGHT.jitter;
    const turn = Math.atan2(railLateral(track, at + 1, side) - railLateral(track, at - 1, side), 2), long = NIGHT.barrierMetres * (1.004 + Math.abs(sampleAt(track, Math.round(at)).curvature * lateral));
    const sinks: { readonly motion?: TileMotion } = inBarrierGap(at, side) ? { motion: 'raise' } : {}, tile = (across: number, y: number, size: Triple): Tile => ({ ...tileAt(track, { station: at, lateral: lateral + side * across, y, size, seed, delay, side, turn }), ...sinks });
    walls.push(tile(0, barrier.height / 2, [barrier.thickness, barrier.height, long]), tile(-0.08, 0.13, [barrier.thickness + 0.16, 0.26, long]));
    rails.push(tile(0.05, barrier.rail, [0.13, 0.09, long]), tile(0.05, barrier.height + 0.12, [0.07, 0.34, 0.09]));
    strips.push(tile(NIGHT.strip.across, NIGHT.strip.height, [NIGHT.strip.wide, NIGHT.strip.tall, long]));
  }
  return { walls, rails, strips };
}

export function buildNight(track: Track, shared: MirageUniforms, mirror?: PlanarReflection): NightView {
  const group = new THREE.Group(), glowing: THREE.Object3D[] = [], fields: TileField[] = [], random = seededRandom(88), dusky: { readonly material: THREE.MeshBasicMaterial; readonly full: THREE.Color }[] = [], glass = new THREE.Color().setRGB(...NIGHT.dusk.glass);
  const wakesAtDusk = (colour: Triple): THREE.MeshBasicMaterial => {
    const material = glow(colour);
    dusky.push({ material, full: material.color.clone() });
    return material;
  };
  const box = (): THREE.BufferGeometry => new THREE.BoxGeometry(1, 1, 1);
  const field = (tiles: readonly Tile[], material: THREE.Material, geometry: THREE.BufferGeometry = box(), shines = false, motion: TileMotion = 'rise'): TileField => {
    const made = createTileField(tiles, material, motion, geometry);
    made.mesh.receiveShadow = !shines;
    group.add(made.mesh);
    if (shines) glowing.push(made.mesh);
    fields.push(made);
    return made;
  };
  const spot = (station: number, lateral: number, y: number, size: Triple, turn = 0, lean = 0): Tile =>
    tileAt(track, { station, lateral, y, size, turn, lean, seed: random(), delay: random() * NIGHT.jitter });
  const concrete = finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1 / 3), color: new THREE.Color().setRGB(...NIGHT.concrete), roughness: 1 }), shared, 'night-concrete', { family: 'cast', boxed: true, baked: true, vertex: CAST_VERTEX, declare: CAST_VERTEX.declare, fragment: `${CAST_WEAR}\n${slotPool(NIGHT.strip.height)}`, lit: CAST_LIT });
  const steel = finish(new THREE.MeshStandardMaterial({ color: NIGHT.metal, roughness: 0.42, metalness: 0.6 }), shared, 'night-steel', { family: 'metal', slim: true, fragment: streetGlow(0.3, 0.12) });

  const barrier = barrierTiles(track);
  takesLight(field(barrier.walls, concrete).mesh, { key: 'barrier', faces: WALL_FACES });
  field(barrier.rails, steel);
  field(barrier.strips, slotLamps(wakesAtDusk(NIGHT.strip.colour), NIGHT.barrierMetres), box(), true);

  const { beam, bulb } = NIGHT, beams: Tile[] = [], bulbs: Tile[] = [], holders: Tile[] = [], posts: Tile[] = [];
  for (let station: number = NIGHT.from + beam.from; station < STATION.rampFrom - 40; station += beam.metres) {
    const long = beam.metres * (1.01 + Math.abs(sampleAt(track, Math.round(station)).curvature * beam.lateral));
    beams.push(spot(station, beam.lateral, beam.y, [beam.width, beam.depth, long]), spot(station, beam.lateral, beam.y + beam.depth / 2 + 0.05, [beam.width + 0.5, 0.18, long]));
  }
  for (let station: number = NIGHT.from + 12; station < STATION.rampFrom - 40; station += bulb.every) {
    const lateral = beam.lateral + bulb.across, y = beam.y - bulb.below, globe = spot(station, lateral, y, [bulb.size, bulb.size, bulb.size]);
    bulbs.push(globe);
    for (const { across, up, size } of RAIL_LAMPS.parts) holders.push(tileAt(track, { station, lateral: lateral + across, y: y + up, size, seed: globe.seed, delay: globe.delay }));
  }
  for (let station: number = NIGHT.from + 16; station < STATION.rampFrom - 40; station += beam.every) {
    posts.push(spot(station, beam.lateral, beam.y / 2 - 5.2, [1.3, beam.y + 5.4, 1.7]), spot(station, beam.lateral, beam.y - 1.5, [3, 1.2, 1.9]), spot(station, beam.lateral, -6.6, [3.6, 1.8, 3.6]));
  }
  takesLight(field([...beams, ...posts], concrete).mesh, { key: 'monorail', faces: WALL_FACES });
  field(holders, steel).mesh.name = RAIL_LAMPS.name;
  givesLight(field(bulbs, wakesAtDusk(bulb.colour), new THREE.SphereGeometry(0.5, 14, 10), true).mesh, { candela: bulb.candela, colour: NIGHT.streetLight });

  const poles: Tile[] = [], heads: Tile[] = [], { lamp } = NIGHT;
  for (let station: number = LAMPS.streetFrom; station < STATION.rampFrom; station += LAMPS.streetSpacing) for (const side of station > NIGHT.plazaTo ? [1, -1] : [1]) {
    if (station < NIGHT.from) continue;
    const lateral = lamp.lateral * side, reach = lamp.reach * side;
    const [head, ...pole] = together([
      spot(station, lateral - reach, lamp.height - 0.06, [0.76, 0.04, 0.24]),
      spot(station, lateral, lamp.height / 2, [0.15, lamp.height, 0.15]), spot(station, lateral, 0.55, [0.3, 1.1, 0.3]), spot(station, lateral - reach / 2, lamp.height, [lamp.reach, 0.1, 0.12]), spot(station, lateral - reach, lamp.height + 0.02, [0.9, 0.12, 0.34]),
    ]);
    poles.push(...pole);
    if (head) heads.push(head);
  }
  field(poles, steel, box(), false, 'raise');
  givesLight(field(heads, wakesAtDusk(lamp.colour), box(), true, 'raise').mesh, { candela: lamp.candela, colour: NIGHT.streetLight, down: true });

  const frames: Tile[] = [];
  NIGHT.gantries.forEach((station, i) => {
    const sign = ROAD_SIGNS[i], tells = station === NIGHT.gantries.at(-1), leg = (lateral: number): Tile => ({ ...spot(station + 0.5, lateral, 4.4, [0.36, 9.2, 0.36]), motion: 'raise' });
    const [board, ...frame] = together([
      tells ? spot(station + 0.2, 0, 7.5, [8.4, 2.8, 0.16]) : spot(station + 0.2, -3.4 + i * 1.2, 7.5, [8.4, 2.8, 0.1]),
      spot(station + 0.5, 0, 8.7, [31, 0.3, 0.3]), spot(station + 0.5, 0, 6.5, [31, 0.2, 0.2]), leg(15.4), leg(-15.2),
      ...Array.from({ length: 15 }, (_, k) => spot(station + 0.5, (k - 7) * 2.05, 7.6, [0.1, 2.4, 0.1], 0, k % 2 === 0 ? -0.7 : 0.7)),
    ]);
    if (!board) return;
    frames.push(...frame);
    if (tells) field([board], jumpBoardMaterial(UNITS), box(), true, 'lower');
    else if (sign) field([board], finish(new THREE.MeshStandardMaterial({ map: roadSign(sign), roughness: 0.6 }), shared, 'road-sign', { family: 'signs', fragment: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.62, 0.55, 0.45);' }), box(), false, 'lower');
  });
  field(frames, steel, box(), false, 'lower');

  const night = { world: 'night' } as const;
  const lay = (geometry: THREE.BufferGeometry, material: THREE.Material, key: string, belowRoad = false): void => {
    const mesh = takesLight(new THREE.Mesh(geometry, material), { key });
    if (OPENINGS.ground.some((name) => name === key)) mayOpen(track, mesh, 'fork');
    if (key === OPENINGS.lane.key) mayOpen(track, mesh, 'lane');
    mesh.receiveShadow = true;
    if (belowRoad) mesh.layers.set(UNREFLECTED_LAYER);
    mesh.layers.enable(WATER_LAYER);
    group.add(mesh);
  };
  const ground = (geometry: THREE.BufferGeometry, tint: Triple, key: string, scale: number): void => lay(geometry, finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('sidewalk', 1 / scale), color: new THREE.Color().setRGB(...tint), roughness: 0.55, side: THREE.DoubleSide }), shared, key, { family: 'walls', ...night, baked: true }), key, true);
  const alongStreet = (profile: readonly ProfilePoint[]): THREE.BufferGeometry => extrude(track, STREET.from, NIGHT.plazaTo, 3, profile);
  const apron = [STREET.apron.land, STREET.apron.sea].map((laterals) => extrude(track, NIGHT.from, STREET.from, 3, laterals.map((lateral) => ({ lateral, y: (lateral > 0 ? vergeHeight(lateral) : 0.05) + STREET.apron.over }))));
  lay(mergeGeometries([...apron, extrude(track, NIGHT.from, STREET.from, 4, STREET.gutter), alongStreet(STREET.parking)]), streetMaterial(shared, 'asphalt', mirror), 'road', true);
  lay(alongStreet(STREET.edge), streetMaterial(shared, 'kerb', mirror), 'trim', true);
  lay(alongStreet(STREET.pavement), streetMaterial(shared, 'slab', mirror), 'paving', true);
  ground(extrude(track, NIGHT.from, STATION.rampFrom + 4, 4, [{ lateral: -12.9, y: 0.04 }, { lateral: -15.4, y: 0.04 }, { lateral: -15.6, y: -0.3 }, { lateral: -15.7, y: -9 }]), NIGHT.quay, 'quay', 3.2);
  ground(extrude(track, NIGHT.plazaTo - 4, STATION.rampFrom + 4, 4, [{ lateral: 12.6, y: 0.04 }, { lateral: 15.4, y: 0.04 }, { lateral: 15.7, y: -9 }]), NIGHT.quay, 'pier', 3.2);

  const plan = planCity(track), retaining = planRetaining(track, plan.walls), furniture = planFurniture(track, plan.street), sheet = shopSigns(), shops = buildShopfronts(plan.street, shared, sheet), maps = surfaceMaps('concrete', 1 / 4), paint = new THREE.Color().setScalar(FACADE.paint), seats = streetSeats(track, plan.street.shops);
  const seated = (geometry: THREE.BufferGeometry, places = new Float32Array(geometry.getAttribute('position').count * 3)): THREE.BufferGeometry => geometry.setAttribute('aSeat', new THREE.BufferAttribute(places, 3));
  const show = (mesh: THREE.Mesh, reflected = true): void => {
    mesh.frustumCulled = false;
    if (reflected) mesh.layers.enable(WATER_LAYER);
    else mesh.layers.set(UNREFLECTED_LAYER);
    group.add(mesh);
    glowing.push(mesh);
  };
  const towers = takesLight(new THREE.Mesh(seated(plan.walls.geometry(), seats.walls(plan.walls)), facadeMaterial(shared, 'facade', { family: 'fronts', world: 'night', baked: true })), { key: 'facade' }), { solid, from, share } = planFootings(plan.walls);
  const footings = borrowsLight(new THREE.Mesh(seated(solid.geometry()), towers.material), { of: towers, from, share });
  footings.name = FOOTING.name;
  show(towers);
  show(footings);
  show(takesLight(new THREE.Mesh(seated(plan.trim.geometry()), towers.material), { key: 'trim' }));
  const masonry = partMaterial(shared, 'part-stone', { ...maps, color: paint, roughness: 0.9 }), ironwork = partMaterial(shared, 'part-metal', { roughness: PARTS.metalRough, metalness: PARTS.metalness }, { family: 'fittings' });
  show(partField(plan.stone, masonry, boxShape(), 'trim', seats.part));
  show(partField([...plan.metal, ...shops.metal], ironwork, boxShape(), 'part-metal', seats.part), false);
  show(partField(plan.round, ironwork, roundShape(), 'part-metal', seats.part), false);
  const nearStone = partMaterial(shared, 'near-stone', { ...maps, color: paint, roughness: 0.9 }), nearMetal = partMaterial(shared, 'near-metal', { roughness: PARTS.metalRough, metalness: PARTS.metalness }, { family: 'fittings' });
  show(mayOpen(track, partField([...retaining.parts, ...furniture.stone], nearStone, boxShape(), 'trim', seats.part), 'fork'));
  show(mayOpen(track, partField([...retaining.iron, ...furniture.metal], nearMetal, boxShape(), 'part-metal', seats.part), 'fork'), false);
  show(mayOpen(track, partField(furniture.round, nearMetal, roundShape(), 'part-metal', seats.part), 'fork'), false);
  show(partField(furniture.cones, wetCloth(partMaterial(shared, 'near-canvas', { roughness: 0.95, side: THREE.DoubleSide, flatShading: true })), coneShape(), 'plaster'));
  show(takesLight(new THREE.Mesh(retaining.stone.geometry(), retainingMaterial(shared)), { key: 'bank' }));
  const late: { readonly mesh: THREE.InstancedMesh; readonly material: THREE.MeshBasicMaterial; readonly full: THREE.Color }[] = [];
  const warming = (geometry: THREE.BufferGeometry, colour: Triple, count: number): THREE.InstancedMesh => {
    const material = glow(colour), mesh = new THREE.InstancedMesh(geometry, material, count);
    late.push({ mesh, material, full: material.color.clone() });
    return mesh;
  };
  const lanterns = warming(new THREE.BoxGeometry(1, 1, 1), RETAINING.lamp.colour, retaining.lamps.length);
  retaining.lamps.forEach((lamp, i) => lanterns.setMatrixAt(i, partMatrix(lamp)));
  givesLight(lanterns, { candela: RETAINING.lamp.candela, colour: NIGHT.streetLight });
  show(lanterns);
  for (const mesh of [...shops.meshes, ...streetSigns(retaining, furniture, shared, sheet), buildFlags(plan.street.shops, shared)]) show(mesh);
  const paper = buildPaperLanterns(track, shared, NIGHT.gantries);
  show(paper.mesh);
  const cars = buildParkedCars(track, shared), trees = buildStreetTrees(track, mirageAssets().flora, shared);
  group.add(cars.group, trees.group);
  glowing.push(cars.group, trees.group);
  const beacons = warming(new THREE.SphereGeometry(0.42, 8, 6), [2.4, 0.12, 0.06], plan.beacons.length), matrix = new THREE.Matrix4();
  plan.beacons.forEach((at, i) => beacons.setMatrixAt(i, matrix.makeTranslation(...at)));
  beacons.frustumCulled = false;
  group.add(beacons);
  glowing.push(beacons);

  return {
    group, glowing,
    update(station, visible) {
      group.visible = visible;
      if (!visible) return;
      const lit = lateLamps(station), dark = duskLamps(station);
      for (const { material, full } of dusky) material.color.copy(glass).lerp(full, dark);
      for (const { mesh, material, full } of late) {
        mesh.visible = lit > 0;
        material.color.copy(full).multiplyScalar(lit);
      }
      paper.update();
      cars.update(station);
      trees.update(station);
      for (const made of fields) made.update((tile) => nightPhase(station, tile.station, tile.delay) * stands(track, tile.station, tile.side));
    },
  };
}
