import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MIRAGE_COAST, roadLift } from '../../../sim/mirage/course.ts';
import { TURN } from '../../../sim/mirage/world.ts';
import { buildTrack, sampleAt } from '../../../sim/track.ts';
import { planCity } from './city.ts';
import { coarseLocator } from './ground-plan.ts';
import { LAND_LOOK, type LandNote } from './land.ts';
import { openPack } from './pack.ts';
import { breaksAt, dustAt, hidesRoad, planRise, rimAt, RISE, RISING, TAKES } from './rise-plan.ts';
import { riseLift } from './turning.ts';

await MeshoptDecoder.ready;

const track = buildTrack(MIRAGE_COAST), plan = planRise(track), towers = plan.clouds.slice(0, RISING.length), { positions } = planCity(track).walls;

test('every cloud lies on the real hill, at the foot of a tower', () => {
  const file = readFileSync(`public/${LAND_LOOK.file}`), land = openPack<LandNote>(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), MeshoptDecoder), { half, cells, low, high } = land.note, packed = land.part('vertices'), WIDE = 14, NEAR = 9;
  for (const { foot: [x, ground, z, tall] } of RISING) {
    let nearest = Number.POSITIVE_INFINITY, level = 0, top = 0;
    for (let at = 0; at < packed.length; at += 4) {
      const metres = Math.hypot((packed[at] ?? 0) * half * 2 / cells - half - x, (packed[at + 2] ?? 0) * half * 2 / cells - half - z);
      if (metres < nearest) {
        nearest = metres;
        level = low + (packed[at + 1] ?? 0) / 65535 * (high - low);
      }
    }
    for (let at = 0; at < positions.length; at += 3) if (Math.hypot((positions[at] ?? 0) - x, (positions[at + 2] ?? 0) - z) < WIDE) top = Math.max(top, positions[at + 1] ?? 0);
    assert.ok(nearest < NEAR && Math.abs(level - ground) < 5, `${x}, ${z}: the hill is at ${level.toFixed(1)}, ${nearest.toFixed(1)} m away`);
    assert.ok(Math.abs(top - ground - tall) < 5, `${x}, ${z}: the tower is ${(top - ground).toFixed(1)} m tall`);
  }
});

test('dust runs only off edges the towers really have', () => {
  for (const { stand: [x, z], ledges } of RISING) for (const [across, along, top] of ledges) {
    let nearest = Number.POSITIVE_INFINITY;
    for (let at = 0; at < positions.length; at += 3) if (Math.hypot((positions[at] ?? 0) - x, (positions[at + 2] ?? 0) - z) < Math.hypot(across, along) / 2 + 1) nearest = Math.min(nearest, Math.abs((positions[at + 1] ?? 0) - top));
    assert.ok(nearest < 1.5, `${x}, ${z}: no edge at ${top} m, the nearest is ${nearest.toFixed(1)} m off`);
  }
  for (const { at, begins, width, long, ground, density } of plan.curtains) {
    const { stand } = RISING.reduce((best, tower) => Math.hypot(tower.stand[0] - at[0], tower.stand[1] - at[2]) < Math.hypot(best.stand[0] - at[0], best.stand[1] - at[2]) ? tower : best);
    assert.ok(Math.hypot(at[0] - stand[0], at[2] - stand[1]) < 24 && at[1] - ground >= RISE.curtains.least && begins > 0 && begins < TAKES);
    assert.ok(width >= RISE.curtains.across[0] / 2 && long > width && density > 0 && density < 1);
  }
  assert.ok(plan.curtains.length > RISING.length * 4 && plan.curtains.length < 400);
});

test('only the outer half of a tongue is a crisp front, everything behind it may join', () => {
  const { tongues } = RISE;
  for (const { puffs } of plan.clouds) assert.ok(puffs.every(({ lead }) => lead >= 0 && lead <= 1));
  for (const { puffs } of towers) {
    const fronts = puffs.filter(({ lead }) => lead > 0).length;
    assert.ok(fronts >= tongues.count * 2 && fronts <= tongues.count * 3 && puffs.some(({ lead }) => lead > 0.5), `${fronts} crisp puffs`);
  }
});

test('the dust bursts out of the ground just before the roof comes through', () => {
  const sooner = Math.min(RISE.tongues.born[0], RISE.sheet.born[0], RISE.boil.born[0], RISE.veil.born[0]);
  for (const [i, { at, breaks, puffs }] of towers.entries()) {
    const tall = RISING[i]?.foot[3] ?? 0, station = TURN.nightFrom + breaks * (TURN.nightTo - TURN.nightFrom), eye = sampleAt(track, Math.round(station)), away = Math.hypot(at[0] - eye.x, at[2] - eye.z);
    assert.ok(-riseLift(breaks, away) < tall + 1 && -riseLift(breaks - 0.03, away) > tall - 1, `${at[0]}: ${riseLift(breaks, away)}`);
    assert.ok(breaks > 0.1 && breaks < 0.6 && puffs.length === RISE.tongues.count * RISE.tongues.beads + RISE.sheet.count + RISE.boil.count + RISE.veil.count);
    assert.ok(sooner > -0.5 && puffs.every(({ born }) => born >= breaks * TAKES + sooner && born < breaks * TAKES + 1));
  }
  assert.equal(breaksAt(track, [0, 0, 0], 0), 1);
});

test('the dust never hides the lanes in front of the car', () => {
  const locate = coarseLocator(track), CAR = 3, LANES = 6;
  for (const { at, puffs } of plan.clouds) for (const puff of puffs) for (let age = 0.1; age < puff.life; age += 0.2) {
    const place = dustAt(puff, puff.born + age);
    assert.ok(place);
    const [x, y, z] = place.at, { station, lateral } = locate(x, z), under = y - place.size / 2 - roadLift(station), half = place.size * Math.max(puff.wide, 1) / 2;
    if (under < CAR) assert.ok(Math.abs(lateral) - half > LANES, `${at.map(Math.round).join(' ')} at ${age.toFixed(1)} s: ${lateral.toFixed(1)} m beside the road, ${(half * 2).toFixed(1)} m wide, ${under.toFixed(1)} m high`);
  }
  const [first] = plan.puffs, beside = sampleAt(track, 800);
  assert.ok(first && hidesRoad({ ...first, from: [beside.x + beside.nx * 14, 0, beside.z + beside.nz * 14], way: [0, 0, 0], falls: 0 }, locate));
  assert.equal(plan.clouds.length - towers.length, Math.floor((RISE.street.stations[1] - RISE.street.stations[0]) / RISE.street.every) + 1);
});

test('the dust streams outwards and downhill and is drawn from the far side to the near one', () => {
  const eye = sampleAt(track, RISE.watched), away = plan.puffs.map((puff) => {
    const { at } = dustAt(puff, puff.born + puff.life / 2) ?? { at: puff.from };
    return Math.hypot(at[0] - eye.x, at[2] - eye.z);
  });
  assert.equal(plan.puffs.length, plan.clouds.reduce((sum, { puffs }) => sum + puffs.length, 0));
  assert.ok(away.every((metres, i) => i === 0 || metres <= (away[i - 1] ?? 0) + 1e-9));
  for (const [i, { puffs }] of towers.entries()) {
    const [x, z] = RISING[i]?.stand ?? [0, 0];
    for (const { from, way, falls } of puffs) assert.ok(Math.hypot(from[0] + way[0] - x, from[2] + way[2] - z) > Math.hypot(from[0] - x, from[2] - z) && falls >= 0);
  }
  for (const { lit, density, thin } of plan.puffs) assert.ok(Math.abs(lit) <= 1 && density > 0 && density <= 1 && thin >= 0 && thin <= 1);
});

test('clods break off the edges once these are above the ground and end below it', () => {
  assert.equal(plan.clods.length, RISING.length * RISE.clods.count);
  for (const { at, released, fly, floor, size } of plan.clods) {
    const turned = released / TAKES, eye = sampleAt(track, Math.round(TURN.nightFrom + Math.min(turned, 1) * (TURN.nightTo - TURN.nightFrom))), high = at[1] + riseLift(turned, Math.hypot(at[0] - eye.x, at[2] - eye.z));
    assert.ok(high > floor && floor < at[1] - RISE.clods.below, `${at}: ${high.toFixed(1)} over ${floor.toFixed(1)}`);
    assert.ok(Math.hypot(fly[0], fly[2]) > 1 && size.every((metres) => metres > 0.3 && metres < 3));
  }
});

test('heaved slabs lean away from the tower and sink again before the night is full', () => {
  assert.equal(plan.slabs.length, RISING.length * RISE.slabs.count);
  for (const [i, { at, out, lean }] of plan.slabs.entries()) {
    const [x, z] = RISING[Math.floor(i / RISE.slabs.count)]?.stand ?? [0, 0];
    assert.ok((at[0] - x) * out[0] + (at[2] - z) * out[1] > 0 && lean > 0 && lean < Math.PI / 2);
  }
  assert.ok(RISE.slabs.high[1] < RISE.slabs.buried && RISE.slabs.takes < RISE.slabs.sinks[0]);
});

test('the edge of a footprint is found in every direction', () => {
  for (const [across, along] of [[20, 10], [8, 24]] as const) for (const yaw of [0, 0.7, -1.9]) for (let way = -3; way < 3; way += 0.25) {
    const [x, z] = rimAt([100, -40, yaw], [across, along, 0], way, 2), dx = x - 100, dz = z + 40, side = dx * Math.cos(yaw) - dz * Math.sin(yaw), ahead = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    assert.ok(Math.abs(Math.max(Math.abs(side) / (across / 2 + 2), Math.abs(ahead) / (along / 2 + 2)) - 1) < 1e-9 && Math.abs(Math.sin(Math.atan2(dz, dx) - way)) < 1e-9);
  }
});

test('the same lap raises the same dust', () => {
  assert.deepEqual(planRise(track), plan);
});
