import * as THREE from 'three';
import { lerp } from '../../../sim/math.ts';
import { courseHeight, deckHeight, SPAN, STATION } from '../../../sim/mirage/course.ts';
import { railOffset } from '../../../sim/relief.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { LAND } from './ground-plan.ts';
import type { Triple } from './solid.ts';
import { SKIN } from './steel-skin.ts';
import { Steelwork } from './steelwork.ts';

export const BRIDGE = {
  towers: [1472, 1704],
  anchors: [1350, 1783],
  panel: 7.25,
  trussFrom: 1376,
  trussTo: 1764,
  tower: {
    top: 50, foot: LAND.seaLevel + 1.6, spread: [12.2, 11], across: [2.1, 1.6], along: [3.3, 2.5],
    crosses: [13.5, 25, 36, 46], sill: -2.7, brace: { neck: 1.05, flare: 2.1, deep: 1.1 }, gusset: { half: 1.7, corner: 3.2, thick: 1.24 },
    crown: [46.6, 50.4], crownPosts: [-3.7, 3.7], saddle: [2.5, 1.5, 4.2], segment: 3.2,
  },
  cable: { lateral: 11, radius: 0.36, sides: 10, low: 3.6, end: 0.35, sideSag: 5.5, saddle: 0.8, step: 3.6, band: [0.7, 0.07] },
  hanger: { thick: 0.085, apart: 0.36, shortest: 1.2 },
  truss: { lateral: 10, top: 0.8, bottom: 5.4, chord: [0.62, 0.74], web: 0.42, tie: 0.3 },
  beam: { drop: 1.3, deep: 1.05, wide: 0.42, reach: 11.1 },
  slab: { thick: 0.34, lateral: 9.4, sink: 0.03 },
  curb: { wide: 0.46, tall: 0.6, step: 4, out: 0.02 },
  rail: { bars: [0.84, 1.12], size: 0.11, posts: 2.42, post: [0.12, 0.62, 0.16], out: 0.26 },
  lip: { metres: 0.7, thick: 0.05 },
  lamps: { from: 1366, every: 28.5, last: 1772, lateral: 9.7, height: 8.4, reach: 2.5, pole: 0.15 },
  pier: { size: [5.4, 5.6], tall: 4.6, base: [35, 11], baseTall: 1.6 },
  anchor: { size: [4.4, 13], lateral: 13.2, tall: 11, footing: { below: 3, steps: [{ out: 2.6, rise: 0.55 }, { out: 1.3, rise: 1.35 }] } },
  abutment: { from: 1762, to: 1802, lateral: 13.4, down: 9 },
} as const;

const { plate, laced, girder, cover, tower: panelled } = SKIN;

export const BRIDGE_SKINS = {
  leg: [panelled, panelled, panelled], strip: [SKIN.plain, cover, cover], brace: [plate, panelled, panelled], crown: [plate, plate, plate], chord: [plate, cover, laced], fall: [plate, plate, plate], post: [plate, laced, laced], tie: [laced, laced, laced], beam: [cover, girder, girder],
} as const satisfies Record<string, readonly [number, number, number]>;

export const bridgeRail = (track: Track, station: number): number => (track.relief ? railOffset(track, track.relief, station) : SPAN.halfWidth);

export function bridgePlace(track: Track): THREE.Matrix4 {
  const at = frameAlong(track, STATION.rampFrom, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), place = new THREE.Matrix4();
  place.makeBasis(new THREE.Vector3(at.nx, 0, at.nz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(at.tx, 0, at.tz));
  return place.setPosition(at.x - at.tx * STATION.rampFrom, 0, at.z - at.tz * STATION.rampFrom);
}

export function cableHeight(station: number): number {
  const { towers: [near, far], anchors: [first, last], cable, tower } = BRIDGE, top = SPAN.height + tower.top + cable.saddle;
  if (station >= near && station <= far) {
    const share = (station - near) / (far - near) * 2 - 1;
    return lerp(SPAN.height + cable.low, top, share * share);
  }
  const share = station < near ? (station - first) / (near - first) : (last - station) / (last - far);
  return lerp(cable.end, top, share) - cable.sideSag * 4 * share * (1 - share);
}

export const roadOn = (station: number): boolean => station < STATION.rampTo || station >= STATION.spanFrom;

const steps = (from: number, to: number, step: number): number[] => {
  const count = Math.max(1, Math.round((to - from) / step));
  return Array.from({ length: count + 1 }, (_, i) => from + (to - from) * i / count);
};

const pairs = (stops: readonly number[]): (readonly [number, number])[] => stops.slice(1).map((to, i) => [stops[i] ?? to, to] as const);

export interface Hanger {
  readonly station: number;
  readonly side: number;
  readonly low: number;
  readonly high: number;
}

export function planHangers(): Hanger[] {
  const { towers, anchors, panel, hanger, trussFrom, trussTo, tower } = BRIDGE, hangers: Hanger[] = [];
  for (const station of steps(trussFrom, trussTo, panel)) {
    const low = deckHeight(station) - BRIDGE.beam.drop, high = cableHeight(station);
    if (station < anchors[0] || station > anchors[1] || high - low < hanger.shortest || towers.some((at) => Math.abs(at - station) < tower.along[0])) continue;
    for (const side of [-1, 1]) hangers.push({ station, side, low, high });
  }
  return hangers;
}

function buildTower(steel: Steelwork, under: Steelwork, station: number): void {
  const { tower } = BRIDGE, base = SPAN.height, sill = deckHeight(station) - base + tower.sill, sideAt = (y: number): number => lerp(tower.spread[0], tower.spread[1], (y + base - tower.foot) / (tower.top + base - tower.foot));
  const sizeAt = (y: number, size: readonly [number, number]): number => lerp(size[0], size[1], (y + base - tower.foot) / (tower.top + base - tower.foot));
  const leg = (into: Steelwork, side: number, low: number, high: number): void => into.member([side * sideAt(low), base + low, station], [side * sideAt(high), base + high, station], {
    wide: [sizeAt(low, tower.across), sizeAt(high, tower.across)], deep: [sizeAt(low, tower.along), sizeAt(high, tower.along)], metres: tower.segment, skins: BRIDGE_SKINS.leg,
  });
  const cross = (into: Steelwork, low: number, high: number): void => {
    const middle = (low + high) / 2, { neck, flare, deep } = tower.brace, { half, corner, thick } = tower.gusset;
    for (const side of [-1, 1]) for (const [end, way] of [[low, -1], [high, 1]] as const) {
      const inner = side * (sideAt(end) - sizeAt(end, tower.across) / 2), waist: Triple = [inner * 0.5, base + (middle + end) / 2, station];
      into.member([0, base + middle, station], waist, { wide: [flare, neck], deep, metres: 3, skins: BRIDGE_SKINS.brace });
      into.member(waist, [inner, base + end, station], { wide: [neck, flare], deep, metres: 3, skins: BRIDGE_SKINS.brace });
      into.plate([[inner, base + end - way * corner, station], [inner - side * corner * 0.82, base + end - way * 0.5, station], [inner - side * corner * 0.55, base + end + way * 0.55, station], [inner, base + end + way * 0.7, station]], [0, 0, thick]);
    }
    into.plate([[-half, base + middle, station], [0, base + middle - half * 1.1, station], [half, base + middle, station], [0, base + middle + half * 1.1, station]], [0, 0, thick]);
  };
  for (const side of [-1, 1]) {
    leg(steel, side, -1, tower.top);
    leg(under, side, tower.foot - base, -1);
    const [wide, tall, long] = tower.saddle, at = side * sideAt(tower.top);
    steel.member([at, base + tower.top, station], [at, base + tower.top + tall, station], { wide, deep: long });
    steel.member([at, base + tower.top + tall, station], [at, base + tower.top + tall + 0.5, station], { wide: wide * 0.7, deep: long * 0.6 });
    for (const face of [-1, 1]) for (const [low, high] of pairs(steps(3, tower.top - 1, 5.2))) steel.member([side * sideAt(low), base + low, station + face * sizeAt(low, tower.along) / 2], [side * sideAt(high), base + high, station + face * sizeAt(high, tower.along) / 2], { wide: 0.5, deep: 0.16, caps: false, skins: BRIDGE_SKINS.strip });
  }
  for (const [low, high] of pairs(tower.crosses)) cross(steel, low, high);
  cross(under, tower.foot - base + 0.8, sill - 0.4);
  for (const y of tower.crown) steel.member([-sideAt(y), base + y, station], [sideAt(y), base + y, station], { wide: 1.6, deep: 1.05, metres: 3, skins: BRIDGE_SKINS.crown });
  for (const x of tower.crownPosts) steel.member([x, base + tower.crown[0], station], [x, base + tower.crown[1] + 1.1, station], { wide: 0.9, deep: 1.3, skins: BRIDGE_SKINS.crown });
  under.member([-sideAt(tower.sill), base + sill, station], [sideAt(tower.sill), base + sill, station], { wide: 1.5, deep: 1.5, metres: 3, skins: BRIDGE_SKINS.crown });
}

export interface BridgePlan {
  readonly steel: Steelwork;
  readonly under: Steelwork;
  readonly concrete: Steelwork;
  readonly foundations: Steelwork;
  readonly footings: Steelwork;
}

export function planBridge(track: Track): BridgePlan {
  const steel = new Steelwork(), under = new Steelwork(), concrete = new Steelwork(), foundations = new Steelwork(), footings = new Steelwork();
  const { towers, anchors, truss, beam, slab, curb, rail, cable, pier, anchor, abutment, lip } = BRIDGE, up: Triple = [0, 1, 0];
  for (const station of towers) {
    buildTower(steel, under, station);
    for (const side of [-1, 1]) foundations.member([side * BRIDGE.tower.spread[0], LAND.seaLevel - 2, station], [side * BRIDGE.tower.spread[0], LAND.seaLevel + pier.tall - 2.8, station], { wide: pier.size[0], deep: pier.size[1], metres: 2 });
    foundations.member([0, LAND.seaLevel - 3, station], [0, LAND.seaLevel - 3 + pier.baseTall + 2, station], { wide: pier.base[0], deep: pier.base[1], metres: 2 });
  }

  const stops = steps(BRIDGE.trussFrom, BRIDGE.trussTo, BRIDGE.panel), topAt = (station: number): number => deckHeight(station) - truss.top, bottomAt = (station: number): number => deckHeight(station) - truss.bottom;
  pairs(stops).forEach(([from, to], i) => {
    for (const side of [-1, 1]) {
      const x = side * truss.lateral;
      under.member([x, topAt(from), from], [x, topAt(to), to], { wide: truss.chord[0], deep: truss.chord[1], up, metres: 3.7, caps: false, skins: BRIDGE_SKINS.chord });
      under.member([x, bottomAt(from), from], [x, bottomAt(to), to], { wide: truss.chord[0], deep: truss.chord[1], up, metres: 3.7, caps: false, skins: BRIDGE_SKINS.chord });
      const falls = i % 2 === 0;
      under.member([x, falls ? topAt(from) : bottomAt(from), from], [x, falls ? bottomAt(to) : topAt(to), to], { wide: truss.web, deep: truss.web, up: [1, 0, 0], caps: false, skins: BRIDGE_SKINS.fall });
      under.member([x, bottomAt(from), from], [x, topAt(from), from], { wide: truss.web * 0.7, deep: truss.web, caps: false, skins: BRIDGE_SKINS.post });
      under.member([x, bottomAt(from), from], [-x, bottomAt(to), to], { wide: truss.tie, deep: truss.tie, up, caps: false, skins: BRIDGE_SKINS.tie });
    }
  });
  for (const station of stops) {
    const y = Math.min(deckHeight(station), roadOn(station) ? courseHeight(station, 0, 0) : SPAN.height) - beam.drop;
    under.member([-beam.reach, y, station], [beam.reach, y, station], { wide: beam.wide, deep: beam.deep, metres: 3.7, skins: BRIDGE_SKINS.beam });
  }

  const decks = [[STATION.rampFrom, STATION.rampTo - 0.02], [STATION.spanFrom, STATION.shoreFrom - 0.02]] as const, height = (station: number): number => courseHeight(station, 0, 0);
  for (const [from, to] of decks) {
    for (const [a, b] of pairs(steps(from, to, 4))) under.member([0, height(a) - slab.thick / 2 - slab.sink, a], [0, height(b) - slab.thick / 2 - slab.sink, b], { wide: slab.lateral * 2, deep: slab.thick, up, caps: a === from || b === to });
    const edge = to < STATION.spanFrom ? to - lip.metres : from;
    steel.member([0, height(edge) + lip.thick / 2, edge], [0, height(edge + lip.metres) + lip.thick / 2, edge + lip.metres], { wide: SPAN.halfWidth * 2, deep: lip.thick, up });
  }
  for (const [from, to] of [[STATION.rampFrom - 4, STATION.rampTo - 0.02], [STATION.spanFrom, abutment.to - 6]] as const) {
    for (const side of [-1, 1]) {
      const outAt = (station: number): number => side * (bridgeRail(track, station) + curb.wide / 2 + curb.out), stand = (station: number): number => height(station);
      for (const [a, b] of pairs(steps(from, to, curb.step))) {
        concrete.member([outAt(a), stand(a) + curb.tall / 2 - 0.05, a], [outAt(b), stand(b) + curb.tall / 2 - 0.05, b], { wide: curb.wide, deep: curb.tall + 0.1, up, caps: a === from || b === to });
        for (const bar of rail.bars) steel.member([outAt(a), stand(a) + bar, a], [outAt(b), stand(b) + bar, b], { wide: rail.size, deep: rail.size, up, caps: a === from || b === to });
      }
      for (const station of steps(from + 0.3, to - 0.3, rail.posts)) steel.member([outAt(station), stand(station) + curb.tall - 0.04, station], [outAt(station), stand(station) + curb.tall - 0.04 + rail.post[1], station], { wide: rail.post[0], deep: rail.post[2] });
    }
  }

  for (const side of [-1, 1]) {
    const x = side * cable.lateral, runs = [[anchors[0], towers[0]], [towers[0], towers[1]], [towers[1], anchors[1]]] as const;
    for (const [from, to] of runs) steel.tube(steps(from, to, cable.step).map((station): Triple => [x, cableHeight(station), station]), cable.radius, cable.sides);
  }
  for (const { station, side, high } of planHangers()) {
    const rise = cableHeight(station + 0.5) - cableHeight(station - 0.5), long = cable.band[0] / 2 / Math.hypot(1, rise);
    steel.tube([[side * cable.lateral, high - rise * long, station - long], [side * cable.lateral, high + rise * long, station + long]], cable.radius + cable.band[1], cable.sides);
  }
  anchors.forEach((station, i) => {
    const way = i === 0 ? -1 : 1, [wide, long] = anchor.size, { below, steps: courses } = anchor.footing, middle = station + way * long * 0.32;
    for (const side of [-1, 1]) {
      foundations.member([side * anchor.lateral, cable.end - anchor.tall, station + way * long * 0.32], [side * anchor.lateral, cable.end + 0.75, station + way * long * 0.32], { wide, deep: long * 0.64, metres: 3 });
      foundations.member([side * anchor.lateral, cable.end - anchor.tall, station + way * long * 0.4], [side * anchor.lateral, cable.end + 1.5, station + way * long * 0.4], { wide: wide * 0.86, deep: long * 0.36, metres: 3 });
      for (const { out, rise } of courses) footings.member([side * anchor.lateral, LAND.seaLevel - below, middle], [side * anchor.lateral, LAND.seaLevel + rise, middle], { wide: wide + out * 2, deep: long * 0.64 + out * 2, metres: 3 });
    }
  });
  foundations.member([0, -slab.thick - abutment.down / 2, abutment.from], [0, -slab.thick - abutment.down / 2, abutment.to], { wide: abutment.lateral * 2, deep: abutment.down, up, metres: 4 });
  return { steel, under, concrete, foundations, footings };
}
