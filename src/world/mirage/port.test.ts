import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { wrapAngle } from '../../../sim/math.ts';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { readModel } from '../../render/models.ts';
import { planCity } from './city.ts';
import { coarseLocator } from './ground-plan.ts';
import type { LandNote } from './land.ts';
import { shapeOf, type LandmarkModel } from './landmark-skin.ts';
import { openPack } from './pack.ts';
import { craneAt, lampsOf, PORT, PORT_LAMPS, portLamps, portMatrix } from './port.ts';
import { DISH_AIM } from './tracking-station.ts';

await MeshoptDecoder.ready;

const STEP = 0.05, FASTEST = { trolley: 4, hoist: 3 } as const, LOAD = { long: 6.2, wide: 1.3, spare: 0.02 } as const;
const PORTAL = { from: -7, to: -1, top: 17.5 } as const, STACKS = { from: -20, to: 28, top: 36 } as const;
const QUAY = { west: -250, east: 190, land: -130, sea: 36, deck: 4 } as const, CAUSEWAY = { to: -490, land: -117, sea: -103 } as const, CLEAR = { road: 60, city: 60, way: 10, land: 1 } as const;
const SIGHT = { eye: 2, up: 0.02, apart: 0.045, stations: [1255, 1300, 1360, 1408] } as const;
const file = readFileSync('public/mirage/landmarks/port.glb'), { scene } = await readModel(new Uint8Array(file).buffer, ''), model: LandmarkModel = { root: scene, pictures: {} };
const track = buildTrack(MIRAGE_COAST), locate = coarseLocator(track), out = portMatrix(), back = out.clone().invert();

function eachPlace(names: readonly string[], use: (place: THREE.Vector3) => void): void {
  const place = new THREE.Vector3();
  for (const name of names) {
    const places = shapeOf(model, name).getAttribute('position');
    for (let i = 0; i < places.count; i++) use(place.fromBufferAttribute(places, i));
  }
}

const offQuay = ({ x, z }: THREE.Vector3): number => Math.hypot(Math.max(QUAY.west - x, 0, x - QUAY.east), Math.max(QUAY.land - z, 0, z - QUAY.sea));
const offCauseway = ({ x, z }: THREE.Vector3): number => Math.hypot(Math.max(CAUSEWAY.to - x, 0, x - QUAY.west), Math.max(CAUSEWAY.land - z, 0, z - CAUSEWAY.sea));

test('the cranes carry their loads smoothly and stay inside their travel', () => {
  const { trolley, hoist, cycle } = PORT;
  for (const crane of PORT.cranes) {
    let before = craneAt(crane, 0);
    for (let seconds = STEP; seconds < cycle.seconds * 2; seconds += STEP) {
      const now = craneAt(crane, seconds);
      assert.ok(Math.abs(now.z - before.z) / STEP < FASTEST.trolley && Math.abs(now.drop - before.drop) / STEP < FASTEST.hoist, `${seconds.toFixed(1)} s`);
      assert.ok(now.z >= trolley.limits[0] && now.z <= trolley.limits[1] && now.drop >= hoist.limits[0] && now.drop <= hoist.limits[1], `${seconds.toFixed(1)} s`);
      before = now;
    }
  }
});

test('a load never touches the stacks, the ship or the portal under it', () => {
  for (const crane of PORT.cranes) {
    const under: (readonly [number, number])[] = [];
    eachPlace(['port-solid'], ({ x, y, z }) => { if (Math.abs(x - crane.x) < LOAD.long && z > STACKS.from && z < STACKS.to && y < STACKS.top) under.push([z, y]); });
    assert.ok(under.length > 100);
    for (let seconds = 0; seconds < PORT.cycle.seconds; seconds += STEP * 4) {
      const { z, drop } = craneAt(crane, seconds), bottom = PORT.trolley.y + PORT.hoist.bottom - drop, top = under.reduce((most, [at, high]) => (Math.abs(at - z) < LOAD.wide ? Math.max(most, high) : most), -Infinity);
      assert.ok(bottom > top + LOAD.spare, `${seconds.toFixed(1)} s: ${bottom.toFixed(2)} over ${top.toFixed(2)}`);
      if (z > PORTAL.from && z < PORTAL.to) assert.ok(bottom > PORTAL.top, `${seconds.toFixed(1)} s`);
    }
  }
});

test('the port stands clear of the road and the monorail beside it', () => {
  let near = Infinity;
  eachPlace(['port-solid', 'port-lattice'], (place) => {
    const { x, z } = place.applyMatrix4(out);
    near = Math.min(near, Math.abs(locate(x, z).lateral));
  });
  assert.ok(near > CLEAR.road, `${near.toFixed(1)} m`);
});

test('no city block stands on the quay or on the causeway to it', () => {
  const { positions } = planCity(track).walls, place = new THREE.Vector3();
  for (let i = 0; i < positions.length; i += 3) {
    place.set(positions[i] ?? 0, 0, positions[i + 2] ?? 0).applyMatrix4(back);
    assert.ok(offQuay(place) > CLEAR.city && offCauseway(place) > CLEAR.way, `${place.x.toFixed(0)}, ${place.z.toFixed(0)}`);
  }
});

test('the sea bed stays under the quay', () => {
  const bytes = readFileSync('public/mirage/coast/land.bin'), land = openPack<LandNote>(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), MeshoptDecoder), { half, cells, low, high } = land.note, packed = land.part('vertices'), place = new THREE.Vector3();
  for (let at = 0; at < packed.length; at += 4) {
    place.set((packed[at] ?? 0) * half * 2 / cells - half, low + (packed[at + 1] ?? 0) / 65535 * (high - low), (packed[at + 2] ?? 0) * half * 2 / cells - half).applyMatrix4(back);
    if (offQuay(place) === 0) assert.ok(place.y < QUAY.deck - CLEAR.land, `${place.x.toFixed(0)}, ${place.z.toFixed(0)}: ${place.y.toFixed(1)} m`);
  }
});

test('the rocket rises beside the cranes and not behind them', () => {
  for (const station of SIGHT.stations) {
    const eye = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), way = Math.atan2(DISH_AIM.pad[0] - eye.x, DISH_AIM.pad[1] - eye.z);
    let apart = Infinity;
    eachPlace(['port-solid', 'port-lattice'], (place) => {
      const { x, y, z } = place.applyMatrix4(out), away = Math.hypot(x - eye.x, z - eye.z);
      if ((y - SIGHT.eye) / away > SIGHT.up) apart = Math.min(apart, Math.abs(wrapAngle(Math.atan2(x - eye.x, z - eye.z) - way)));
    });
    assert.ok(apart > SIGHT.apart, `station ${station}: ${apart.toFixed(3)}`);
  }
});

test('every lamp of the port has a known kind, and only the red ones beat', () => {
  const lamps = lampsOf(model);
  assert.ok(lamps.length > 20 && lamps.every(([kind, ...rest]) => kind in PORT_LAMPS && rest.every(Number.isFinite)));
  portLamps(lamps).forEach(({ metres, pulse }, i) => assert.ok(metres > 0 && (pulse !== undefined) === (lamps[i]?.[0] === 'red')));
});
