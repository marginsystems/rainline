import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack, sampleAt } from '../../../sim/track.ts';
import { planCity } from './city.ts';
import { FACADE } from './facade.ts';
import { FRONTAGE } from './frontage.ts';
import { STREET_SEATS, streetSeats } from './street-seats.ts';

const track = buildTrack(MIRAGE_COAST), plan = planCity(track), { shops } = plan.street, seats = streetSeats(track, shops);

test('a place beside the road knows how far along the lap it stands', () => {
  for (let station = 700; station <= 1286; station += 13) {
    const { x, z, nx, nz } = sampleAt(track, station);
    assert.ok(Math.abs(seats.station(x + nx * FRONTAGE.lateral, z + nz * FRONTAGE.lateral) - station) < 2, String(station));
  }
});

test('only walls beside the road get lamp light, and most where they face it', () => {
  const made = seats.walls(plan.walls), { count, tags } = plan.walls;
  let facing = 0;
  for (let i = 0; i < count; i++) {
    const lamp = made[i * 3 + 1] ?? 0, near = (tags[i * 4 + 2] ?? 0) > FACADE.nearTag / 2;
    if (near) assert.ok(lamp >= STREET_SEATS.facing - 1e-6 && lamp <= 1.001);
    else assert.deepEqual([made[i * 3], lamp, made[i * 3 + 2]], [0, 0, 0]);
    if (lamp > 0.9) facing++;
  }
  assert.ok(facing > 2000, String(facing));
});

test('a cornice or a rail carries the way along the street from one end to the other', () => {
  const short = plan.stone.filter(({ near, size }) => near && size[0] < 6);
  for (let i = 0; i < short.length; i += 23) {
    const part = short[i];
    if (!part) continue;
    const [station, stretch, lamp] = seats.part(part), end = (side: number): number => seats.station(part.x + Math.cos(part.yaw) * part.size[0] * side, part.z - Math.sin(part.yaw) * part.size[0] * side);
    for (const side of [-0.5, 0.5]) assert.ok(Math.abs(end(side) - station - stretch * side) < 0.8, `${station}`);
    assert.equal(lamp, 1);
  }
  const far = plan.stone.find(({ near }) => !near);
  assert.ok(far && seats.part(far).every((value) => value === 0));
});

test('an open shop lights the wall above it more than a dim one, and a closed shutter not at all', () => {
  const { hours, most, power } = STREET_SEATS.shop;
  assert.ok(hours.open > hours.display && hours.display > 0 && hours.shutter === 0);
  for (const { shop, stand, across, front, open } of shops) {
    const spill = seats.spill(...stand.at(across, front));
    assert.ok(spill <= most && (!open || spill >= Math.min(power * hours[shop.night], most) - 1e-9), shop.name);
  }
  assert.equal(seats.spill(0, 0), 0);
});
