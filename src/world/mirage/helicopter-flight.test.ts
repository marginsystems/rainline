import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clamp, mod, smoothstep, wrapAngle } from '../../../sim/math.ts';
import { deckHeight, MIRAGE_COAST, roadLift, STATION } from '../../../sim/mirage/course.ts';
import { planRaceLine } from '../../../sim/mirage/race-line.ts';
import { worldAt } from '../../../sim/mirage/world.ts';
import { buildTrack, frameAlong, type TrackFrame } from '../../../sim/track.ts';
import { CHASE } from '../../camera/chase-camera.ts';
import { BRIDGE } from './bridge-plan.ts';
import { planCity } from './city.ts';
import { DRESS, HOUSE_ROW, PLANT_ROW, POLE_ROW, ROCK_ROW, type DressNote } from './dress.ts';
import { coarseLocator, LAND, type Bearing } from './ground-plan.ts';
import { createFlight, FLIGHT, loopCurve, planFlight, type FlightState } from './helicopter-flight.ts';
import type { KitNote } from './kit.ts';
import { LAND_LOOK, type LandNote } from './land.ts';
import { MONORAIL } from './monorail.ts';
import { openPack, type Pack } from './pack.ts';

const MAP = { cell: 4, side: 480 }, HALF = MAP.cell * MAP.side / 2, ROTOR = 5.3, FRAME = 1 / 60;
const PICTURE = { wide: 16 / 9, across: 0.82, above: 0.85, below: -0.1 }, CAR = { gain: 12, brake: 26 };
const DISH = { x: 82, z: -113, clear: 40 }, ARCHES = { station: 2238, half: 14, right: -36, top: 26 }, BOATS = { from: 1700, to: 1900, masts: 5.3 };
const FLAT: readonly [tall: number, wide: number] = [0, 0];
const KITS = ['flora/agave', 'flora/bougain', 'flora/cypress', 'flora/olive', 'flora/scrub', 'flora/umbrella', 'flora/vine', 'houses/houses', 'poles/poles', 'rocks/rocks'];

await MeshoptDecoder.ready;
const track = buildTrack(MIRAGE_COAST), plan = planFlight(track), line = planRaceLine(track), locate = coarseLocator(track);

function open<Note>(path: string): Pack<Note> {
  const file = readFileSync(`public/${path}`);
  return openPack<Note>(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), MeshoptDecoder);
}

function groundMap(): Float32Array {
  const pack = open<LandNote>(LAND_LOOK.file), { half, cells, low, high } = pack.note, packed = pack.part('vertices'), corners = pack.part('triangles'), map = new Float32Array(MAP.side ** 2).fill(LAND.seaLevel), scale = half * 2 / cells;
  const corner = (i: number): readonly [number, number, number] => {
    const at = (corners[i] ?? 0) * 4, flat = (k: number): number => ((packed[at + k] ?? 0) * scale - half + HALF) / MAP.cell;
    return [flat(0), low + (packed[at + 1] ?? 0) / 65535 * (high - low), flat(2)];
  };
  const from = (...values: number[]): number => Math.max(0, Math.floor(Math.min(...values))), to = (...values: number[]): number => Math.min(MAP.side - 1, Math.ceil(Math.max(...values)));
  for (let i = 0; i < corners.length; i += 3) {
    const [ax, ay, az] = corner(i), [bx, by, bz] = corner(i + 1), [cx, cy, cz] = corner(i + 2), turn = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(turn) < 1e-6) continue;
    for (let z = from(az, bz, cz); z <= to(az, bz, cz); z++) for (let x = from(ax, bx, cx); x <= to(ax, bx, cx); x++) {
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / turn, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / turn, w = 1 - u - v;
      if (Math.min(u, v, w) > -0.02) map[z * MAP.side + x] = Math.max(map[z * MAP.side + x] ?? 0, u * ay + v * by + w * cy);
    }
  }
  return map;
}

const ground = groundMap();
function groundUnder(x: number, z: number): number {
  let top = -Infinity;
  for (let j = Math.floor((z - ROTOR + HALF) / MAP.cell); j <= (z + ROTOR + HALF) / MAP.cell; j++) for (let i = Math.floor((x - ROTOR + HALF) / MAP.cell); i <= (x + ROTOR + HALF) / MAP.cell; i++) top = Math.max(top, ground[j * MAP.side + i] ?? 0);
  return top;
}

interface Standing {
  readonly x: number;
  readonly z: number;
  readonly top: number;
  readonly wide: number;
}

function standing(): Standing[] {
  const dress = open<DressNote>(DRESS.file), sizes = new Map<string, readonly [tall: number, wide: number]>();
  for (const kit of KITS) for (const { name, low, high } of open<KitNote>(`mirage/${kit}.bin`).note.pieces) {
    const known = sizes.get(name)?.[0] ?? 0, tall = high[1] ?? 0;
    if (tall > known) sizes.set(name, [tall, Math.max(high[0] ?? 0, high[2] ?? 0, -(low[0] ?? 0), -(low[2] ?? 0))]);
  }
  return ([['plants', PLANT_ROW], ['poles', POLE_ROW], ['houses', HOUSE_ROW], ['rocks', ROCK_ROW]] as const).flatMap(([part, row]) => {
    const values = dress.part(part), wide = Object.keys(row).length, names = dress.note[part];
    return Array.from({ length: values.length / wide }, (_, i): Standing => {
      const value = (k: number): number => values[i * wide + k] ?? 0, name = names[value(row.piece)] ?? '', scale = 'scale' in row ? value(row.scale) : 1, [tall, reach] = sizes.get(name) ?? sizes.get(`${name}-near`) ?? sizes.get(`${name}-mid`) ?? FLAT;
      return { x: value(row.x), z: value(row.z), top: value(row.y) + tall * scale, wide: Math.min(9, reach * scale) };
    });
  });
}

interface Moment extends FlightState {
  readonly station: number;
  readonly across: number;
  readonly above: number;
}

const frameAt = (station: number): TrackFrame => frameAlong(track, mod(station, track.length), { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });

function onPicture(station: number, pace: number, { x, y, z }: FlightState): { readonly across: number; readonly above: number } {
  const at = frameAt(station), next = frameAt(station + pace * CHASE.turnLookSeconds), heading = Math.atan2(at.tx, at.tz), look = heading + clamp(wrapAngle(Math.atan2(next.tx, next.tz) - heading), -CHASE.turnLookMax, CHASE.turnLookMax);
  const height = CHASE.height + pace * CHASE.heightPerSpeed, down = Math.atan2(height - CHASE.lookHeight, CHASE.distance + CHASE.lookAhead), half = Math.tan((CHASE.fov + CHASE.fovAtSpeed * smoothstep(CHASE.fovMinSpeed, CHASE.fovMaxSpeed, pace)) * Math.PI / 360);
  const dx = x - at.x + at.tx * CHASE.distance, dy = y - roadLift(station) - deckHeight(station) - height, dz = z - at.z + at.tz * CHASE.distance, ahead = dx * Math.sin(look) + dz * Math.cos(look), deep = Math.max(ahead * Math.cos(down) - dy * Math.sin(down), 0.01) * half;
  return { across: (dz * Math.sin(look) - dx * Math.cos(look)) / deep / PICTURE.wide, above: (dy * Math.cos(down) + ahead * Math.sin(down)) / deep };
}

function fly(speedAt: (station: number, clock: number) => number, laps: number, frame = FRAME): Moment[] {
  const flight = createFlight(plan), { state } = flight, moments: Moment[] = [];
  let along = 0, pace = 0;
  flight.place(0);
  for (let clock = 0; along < track.length * laps; clock += frame) {
    pace += clamp(speedAt(mod(along, track.length), clock) - pace, -CAR.brake * frame, CAR.gain * frame);
    along += pace * frame;
    const station = mod(along, track.length);
    flight.update(frame, station, pace, worldAt(station).shelter);
    moments.push({ ...state, station, ...onPicture(station, pace, state) });
  }
  return moments;
}

const DRIVES: Readonly<Record<string, readonly Moment[]>> = {
  slow: fly((station) => line.speedAt(station) * 0.6, 1.1),
  race: fly((station) => line.speedAt(station), 2.1),
  boost: fly((station) => line.speedAt(station) * 1.25, 2.1),
  stops: fly((station, clock) => (clock % 19 > 13 ? 0 : line.speedAt(station)), 1.6),
  phone: fly((station) => line.speedAt(station) * 1.1, 1.1, 1 / 24),
};
const each = (check: (moment: Moment, name: string) => void): void => {
  for (const [name, moments] of Object.entries(DRIVES)) for (const moment of moments) check(moment, `${name} at ${moment.station.toFixed(0)}`);
};

test('a loop curve meets every stop and goes on smoothly over the start line', () => {
  const stops = [0, 7, 15, 22], values = [1, 4, -2, 3], curve = loopCurve(stops, values, 30);
  stops.forEach((stop, i) => assert.ok(Math.abs(curve(stop).value - (values[i] ?? 0)) < 1e-9));
  for (const at of [...stops, 30]) for (const part of ['value', 'slope', 'bend'] as const) assert.ok(Math.abs(curve(at - 1e-7)[part] - curve(at + 1e-7)[part]) < 1e-5, `${part} at ${at}`);
});

test('the driver can always see the helicopter on the open road', () => {
  each(({ station, across, above }, where) => {
    if (station > STATION.tunnelFrom && station < STATION.tunnelTo) return;
    assert.ok(Math.abs(across) < PICTURE.across && above < PICTURE.above && above > PICTURE.below, `${where}: ${across.toFixed(2)} across, ${above.toFixed(2)} up`);
  });
});

test('it stays clear of the ground, the trees, the houses and the poles', () => {
  const things = standing();
  assert.ok(things.length > 10000);
  each((at, where) => assert.ok(at.y - groundUnder(at.x, at.z) > 7, `${where}: ${(at.y - groundUnder(at.x, at.z)).toFixed(1)} m over the ground`));
  for (const [name, moments] of Object.entries(DRIVES)) for (let i = 0; i < moments.length; i += 6) {
    const at = moments[i];
    if (at) for (const { x, z, top, wide } of things) assert.ok(at.y - top > 2.4 || Math.hypot(x - at.x, z - at.z) > ROTOR + wide, `${name} at ${at.station.toFixed(0)}: ${(at.y - top).toFixed(1)} m over something`);
  }
});

test('it stays clear of the city, the monorail, the bridge, the boats and the great things beside the road', () => {
  const { positions } = planCity(track).walls;
  const near = (at: Bearing, from: number, to: number): boolean => at.station > from && at.station < to;
  each(({ x, y, z }, where) => {
    const at = locate(x, z), over = y - roadLift(at.station);
    if (near(at, MONORAIL.start - 60, MONORAIL.last + 10) && Math.abs(at.lateral - MONORAIL.lateral) < ROTOR + 3) assert.ok(over - MONORAIL.rest - MONORAIL.body.tall > 5, `${where}: the monorail`);
    if (near(at, ...BRIDGE.anchors)) assert.ok(-at.lateral - BRIDGE.tower.spread[0] > ROTOR - 0.5, `${where}: the bridge`);
    if (near(at, BOATS.from, BOATS.to)) assert.ok(y - BOATS.masts > 3.5, `${where}: the masts`);
    if (near(at, ARCHES.station - ARCHES.half, ARCHES.station + ARCHES.half)) assert.ok(at.lateral < ARCHES.right || over > ARCHES.top + 5, `${where}: the arches`);
    assert.ok(Math.hypot(x - DISH.x, z - DISH.z) > DISH.clear, `${where}: the dish`);
  });
  for (const moments of Object.values(DRIVES)) for (let i = 0; i < moments.length; i += 40) {
    const at = moments[i];
    if (at) for (let k = 0; k < positions.length; k += 9) assert.ok((positions[k + 1] ?? 0) < at.y - 12 || Math.hypot((positions[k] ?? 0) - at.x, (positions[k + 2] ?? 0) - at.z) > 14, `the city at ${at.station.toFixed(0)}`);
  }
});

test('it flies like a machine with weight', () => {
  const { most, lean } = FLIGHT;
  for (const [name, moments] of Object.entries(DRIVES)) {
    const frame = name === 'phone' ? 1 / 24 : FRAME;
    moments.forEach((at, i) => {
      const before = moments[i - 1], where = `${name} at ${at.station.toFixed(0)}`;
      if (!before) return;
      assert.ok(Math.hypot(at.x - before.x, at.y - before.y, at.z - before.z) < (Math.hypot(before.vx, before.vy, before.vz) + most.hiddenPush * frame) * frame * 1.05 + 0.01, `${where}: a jump`);
      assert.ok(Math.hypot(at.vx - before.vx, at.vz - before.vz) < most.hiddenPush * frame * 1.01, `${where}: a push`);
      assert.ok(Math.abs(wrapAngle(at.yaw - before.yaw)) < most.turn * frame * 1.01 && Math.abs(at.roll - before.roll) < most.tilt * frame * 1.01 && Math.abs(at.pitch - before.pitch) < most.tilt * frame * 1.01, `${where}: a snap`);
      assert.ok(Math.abs(at.pitch) < lean.pitch * 1.1 && Math.abs(at.roll) < lean.roll * 1.1, `${where}: too far over`);
    });
  }
});

test('its nose drops when it speeds up and it leans into the bend', () => {
  const start = (DRIVES.race ?? []).slice(20, 90), bend = (DRIVES.race ?? []).filter(({ station }) => station > 880 && station < 1040);
  assert.ok(Math.max(...start.map(({ pitch }) => pitch)) > 0.12);
  assert.ok(bend.length > 100 && bend.every(({ roll }) => roll > 0.22));
});

test('it hovers almost still over a car that stands, and never quite', () => {
  const flight = createFlight(plan), xs: number[] = [];
  flight.place(1500);
  for (let i = 0; i < 1200; i++) {
    flight.update(FRAME, 1500, 0);
    xs.push(flight.state.x);
  }
  const range = Math.max(...xs) - Math.min(...xs);
  assert.ok(range > 0.2 && range < 2.5, `${range.toFixed(2)} m`);
  assert.ok(Math.abs(flight.state.pitch) < 0.05 && Math.abs(flight.state.roll) < 0.08);
});

test('a car that is put somewhere else finds it in its place there', () => {
  const flight = createFlight(plan);
  flight.place(300, 60);
  flight.update(FRAME, 1900, 0);
  const { x, y, z } = plan.at(1900);
  assert.deepEqual([flight.state.x, flight.state.y, flight.state.z], [x.value, y.value, z.value]);
  flight.place(2590, 60);
  flight.update(FRAME, 2591, 60);
  for (let along = 2592; along < 2620; along++) flight.update(FRAME, mod(along, track.length), 60);
  const at = plan.at(mod(2619, track.length));
  assert.ok(Math.hypot(at.x.value - flight.state.x, at.z.value - flight.state.z) < 6);
});
