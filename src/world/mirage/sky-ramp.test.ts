import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { SEA_LEVEL, SKY } from '../../../sim/mirage/sky-way.ts';
import { BAKE_WORLD } from '../../../tools/mirage-plan.ts';
import { WATER_LAYER } from '../../render/reflection.ts';
import { FRAME } from './deck-build.ts';
import { buildFork } from './fork.ts';
import { HEAVE, settledAt, SWING } from './heave.ts';
import type { Landmark, LandmarkSite, LandmarkView } from './landmarks.ts';
import { buildSkyRamp, SKY_RAMP_LOOK } from './sky-ramp.ts';
import { buildSlipway } from './slipway.ts';
import { floorAt, nearestOn, railOn, rampSections, spotOn, waysOf } from './way-deck.ts';

const { track, shared } = BAKE_WORLD, site = { track, shared, stage: {} } as unknown as LandmarkSite, ways = waysOf(track), sky = ways.sky.track;
const seen = (station: number, split = 0): LandmarkView => ({ station, night: 1, route: { split } }) as unknown as LandmarkView;

function corners(landmark: Landmark, use: (x: number, y: number, z: number, name: string) => void): void {
  const spot = new THREE.Vector3();
  landmark.group.updateMatrixWorld(true);
  landmark.group.traverse((mesh) => {
    if (!(mesh instanceof THREE.Mesh) || !mesh.visible) return;
    const geometry: THREE.BufferGeometry = mesh.geometry, position = geometry.getAttribute('position'), index = geometry.getIndex(), { start, count } = geometry.drawRange, total = index ? index.count : position.count;
    for (let i = start; i < Math.min(total, start + count); i++) {
      spot.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
      use(spot.x, spot.y, spot.z, mesh.name);
    }
  });
}

test('nothing reaches into the room of a car on the ramp or on the sea ramp once they stand', () => {
  for (const [make, station, from, to] of [[buildSkyRamp, HEAVE.waves.deck.until - HEAVE.goes.metres, SKY.parts - 12, SKY.leaps], [buildSlipway, HEAVE.waves.slip.until - HEAVE.goes.metres, SKY.wheels, SKY.closes]] as const) {
    const landmark = make(site);
    landmark.update(seen(station));
    corners(landmark, (x, y, z, name) => {
      const { progress, lateral } = nearestOn(sky, x, z, from - 30, to + 30);
      if (progress < from || progress > to) return;
      const left = railOn(track, progress, 1) - 0.02, right = -railOn(track, progress, -1) + 0.02, up = y - floorAt(sky, progress, 0);
      assert.ok(lateral > left || lateral < right || up < 0.02 || up > 3.4, `${name} at ${progress.toFixed(1)} ${lateral.toFixed(2)} stands ${up.toFixed(2)} high`);
    });
  }
});

test('the sea mirrors the deck that rises out of it, but not the top of the road high above it', () => {
  for (const [make, name, mirrored] of [[buildSkyRamp, 'ramp-deck', false], [buildSkyRamp, 'ramp-steel', true], [buildFork, 'fork-marks', false], [buildSlipway, 'slip-deck', true]] as const) {
    const parts: THREE.Object3D[] = [];
    make(site).group.traverse((part) => { if (part.name === name) parts.push(part); });
    assert.ok(parts.length > 0 && parts.every(({ layers }) => layers.isEnabled(WATER_LAYER) === mirrored), name);
  }
});

test('the ramp swings up as one arm before the eyes of the first car, its joints closed and its lamps on it', () => {
  const landmark = buildSkyRamp(site), sections = rampSections(track), hinge = sections.findIndex(({ to }) => to > SKY.climbs), movers: THREE.Mesh[] = [], { trigger } = SWING.wave, ready = settledAt(SWING.wave, SWING.wave.from), lights = landmark.overlays?.find((one) => one instanceof THREE.Points);
  landmark.group.traverse((mesh) => { if (mesh instanceof THREE.Mesh && mesh.name === 'ramp-deck') movers.push(mesh); });
  movers.shift();
  assert.equal(movers.length, sections.length);
  assert.ok(lights instanceof THREE.Points && (sections[hinge]?.main ?? 0) - ready > 29, `${ready}`);
  const place = lights.geometry.getAttribute('position'), end = (i: number, along: number): THREE.Vector3 => new THREE.Vector3(...spotOn(sky, along, 0)).applyMatrix4(movers[i]?.matrix ?? new THREE.Matrix4());
  let tip = Number.NaN;
  for (let station = trigger + 0.25; station < ready; station += 0.25) {
    landmark.update(seen(station));
    for (let i = hinge; i < sections.length - 1; i++) {
      const joint = sections[i]?.to ?? 0, [one, next] = [end(i, joint), end(i + 1, joint)];
      assert.ok(movers[i]?.visible && Math.abs(one.y - next.y) < 0.02 && Math.hypot(one.x - next.x, one.z - next.z) < 0.15, `section ${i} at ${station}: ${one.y} ${next.y}`);
    }
    const now = end(sections.length - 1, sections.at(-1)?.to ?? 0).y;
    assert.ok(!(Math.abs(now - tip) > 0.11), `the tip jumps from ${tip} to ${now} at ${station}`);
    tip = now;
    if (station === trigger + 80.25) {
      const highest = Math.max(...Array.from({ length: place.count }, (_, i) => place.getY(i)));
      assert.ok(tip > 1 && tip < 5 && highest > tip && highest < tip + 1.3, `the lamps shine at ${highest} over ${tip}`);
    }
  }
  landmark.update(seen(ready + 1));
  assert.ok(movers.every(({ visible }) => !visible) && Math.max(...Array.from({ length: place.count }, (_, i) => place.getY(i))) > 8.4);
});

test('the runway lamps stand on the kerb in front of the rails, where the driver sees them', () => {
  const { lamp } = SKY_RAMP_LOOK, { rail } = FRAME, tall = rail.kerb[1] + lamp.base[2] + lamp.collar[2] + lamp.lens[1], landmark = buildSkyRamp(site), lights = landmark.overlays?.find((one) => one instanceof THREE.Points);
  assert.ok(lamp.off + lamp.lens[0] / 2 < rail.ledge && lamp.off - lamp.lens[0] / 2 > 0);
  assert.ok(tall < rail.beams[0] - rail.beam / 2, `${tall}`);
  assert.ok(lights instanceof THREE.Points);
  const geometry: THREE.BufferGeometry = lights.geometry, place = geometry.getAttribute('position'), tone = geometry.getAttribute('aTone');
  const left = Array.from({ length: place.count }, (_, i) => ({ ...nearestOn(sky, place.getX(i), place.getZ(i), SKY.parts - 20, SKY.leaps + 10), tone: tone.getX(i), green: tone.getY(i) })).filter(({ lateral, progress, green }) => lateral > 0 && progress > SKY.nose && green > 0.1).sort((a, b) => a.progress - b.progress);
  assert.ok(left.length > 15);
  left.slice(1).forEach((one, i) => assert.ok(one.tone > (left[i]?.tone ?? 0), `${one.progress}`));
});

test('two red lamps mark the end of the rails at the tip, clear of the way', () => {
  const lights = buildSkyRamp(site).overlays?.find((one) => one instanceof THREE.Points), { rail, tip } = SKY_RAMP_LOOK;
  assert.ok(lights instanceof THREE.Points);
  const place = lights.geometry.getAttribute('position'), tone = lights.geometry.getAttribute('aTone'), red = Array.from({ length: place.count }, (_, i) => i).filter((i) => tone.getY(i) < 0.1).map((i) => ({ ...nearestOn(sky, place.getX(i), place.getZ(i), SKY.climbs, SKY.leaps + 10), y: place.getY(i) }));
  assert.equal(red.length, 2);
  for (const { progress, lateral, y } of red) {
    assert.ok(Math.abs(progress - (SKY.leaps - rail.short - tip.back)) < 0.05 && Math.abs(lateral) > railOn(track, progress, lateral > 0 ? 1 : -1) + FRAME.rail.face);
    assert.ok(Math.abs(y - floorAt(sky, progress, 0) - FRAME.rail.post[1] - 0.1) < 0.05, `${y}`);
  }
});

test('the divider keeps out of both ways', () => {
  const landmark = buildFork(site);
  landmark.update(seen(HEAVE.waves.wall.until - HEAVE.goes.metres));
  corners(landmark, (x, y, z, name) => {
    if (name === 'fork-quay' || name === 'fork-marks' || y < 0.03 || y > 1.35) return;
    const main = nearestOn(track, x, z, 1240, 1340), along = ways.sky.fromMain(main.progress);
    if (along > SKY.nose) return;
    const { at, half } = ways.gore(along), room = along < SKY.parts + 25 ? 0.2 : 0.06;
    assert.ok(Math.abs(main.lateral - at) < half + room, `${name} at ${along.toFixed(1)}: ${(main.lateral - at).toFixed(2)} of ${half.toFixed(2)}`);
  });
});

test('everything is under the water or the ground before its wave and again when the wave ends', () => {
  for (const make of [buildSkyRamp, buildSlipway, buildFork]) {
    const landmark = make(site), wave = make === buildSlipway ? HEAVE.waves.slip : HEAVE.waves.deck;
    landmark.update(seen(wave.trigger - 1));
    corners(landmark, (_x, _y, _z, name) => assert.fail(`${name} is shown before its wave`));
    landmark.update(seen(wave.trigger + 1));
    if (make !== buildFork) corners(landmark, (_x, y, _z, name) => assert.ok(y < SEA_LEVEL + 0.6, `${name} pokes out at ${y}`));
    landmark.update(seen(wave.until - 0.5));
    corners(landmark, (_x, y, _z, name) => assert.ok(y < SEA_LEVEL - 2.5, `${name} still stands at ${y}`));
  }
});
