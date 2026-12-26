import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { SEA_LEVEL, SKY } from '../../../sim/mirage/sky-way.ts';
import { BAKE_WORLD } from '../../../tools/mirage-plan.ts';
import { WATER_LAYER } from '../../render/reflection.ts';
import { FRAME } from './deck-build.ts';
import { buildFork } from './fork.ts';
import { DRAWBRIDGE, drawPose } from './draw-plan.ts';
import { DRAW_TOWER } from './draw-tower.ts';
import { HEAVE } from './heave.ts';
import type { Landmark, LandmarkSite, LandmarkView } from './landmarks.ts';
import { buildSkyRamp, SKY_RAMP_LOOK } from './sky-ramp.ts';
import { buildSlipway } from './slipway.ts';
import { DECK, floorAt, nearestOn, railOn, rampSections, spotOn, waysOf } from './way-deck.ts';

const { track, shared } = BAKE_WORLD, site = { track, shared, stage: {} } as unknown as LandmarkSite, ways = waysOf(track), sky = ways.sky.track;
const seen = (station: number, split = 0): LandmarkView => ({ station, night: 1, dt: 1 / 60, speed: 50, route: { split }, eye: new THREE.Vector3(0, 2, station) }) as unknown as LandmarkView;

function corners(landmark: Landmark, use: (x: number, y: number, z: number, name: string) => void): void {
  const spot = new THREE.Vector3();
  landmark.group.updateMatrixWorld(true);
  landmark.group.traverseVisible((mesh) => {
    if (!(mesh instanceof THREE.Mesh)) return;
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

test('the sea mirrors the deck that rises out of it and the leaf that stands over it, but not the top of the low road', () => {
  for (const [make, name, mirrored] of [[buildSkyRamp, 'ramp-deck', false], [buildSkyRamp, 'draw-deck', true], [buildSkyRamp, 'ramp-steel', true], [buildFork, 'fork-marks', false], [buildSlipway, 'slip-deck', true]] as const) {
    const parts: THREE.Object3D[] = [];
    make(site).group.traverse((part) => { if (part.name === name) parts.push(part); });
    assert.ok(parts.length > 0 && parts.every(({ layers }) => layers.isEnabled(WATER_LAYER) === mirrored), name);
  }
});

test('the leaf turns as one piece about its hinge, stands high over the bay, comes down in one sweep and closes with the road', () => {
  const landmark = buildSkyRamp(site), sections = rampSections(track), base = sections.find(({ to }) => to > SKY.climbs)?.from ?? 0, { rises, falls, rebound, stands } = DRAWBRIDGE, pose = { up: 0, open: 0 };
  const deck = landmark.group.getObjectByName('draw-deck'), lights = deck?.parent?.children.find((one) => one instanceof THREE.Points), place = new THREE.Vector3();
  assert.ok(deck instanceof THREE.Mesh && lights instanceof THREE.Points);
  const end = (along: number): THREE.Vector3 => place.set(...spotOn(sky, along, 0)).applyMatrix4(deck.matrixWorld).clone(), hinge = new THREE.Vector3(...spotOn(sky, base, 0));
  let tip = Number.NaN;
  for (let station: number = rises; station < rebound.until + 4; station += 0.25) {
    landmark.update(seen(station));
    landmark.group.updateMatrixWorld(true);
    const now = end(SKY.leaps - 0.01).y;
    assert.ok(end(base).distanceTo(hinge) < 1e-6, `${station}`);
    assert.ok(!(Math.abs(now - tip) > 0.3), `the tip jumps from ${tip} to ${now} at ${station}`);
    tip = now;
  }
  assert.ok(Math.abs(tip - floorAt(sky, SKY.leaps - 0.01, 0)) < 1e-6);
  landmark.update(seen(falls[0] - 1));
  landmark.group.updateMatrixWorld(true);
  assert.ok(end(SKY.leaps - 0.01).y > 60 && drawPose(falls[0] - 1, pose).open === stands);
  const spots = lights.geometry.getAttribute('position'), highest = Math.max(...Array.from({ length: spots.count }, (_, i) => place.fromBufferAttribute(spots, i).applyMatrix4(lights.matrixWorld).y));
  assert.ok(highest > 60 && highest < 80, `${highest}`);
});

test('the leaf follows the first car, and the road in front of it is up before it lands', () => {
  const landmark = buildSkyRamp(site), near: THREE.Mesh[] = [], { falls } = DRAWBRIDGE, deck = landmark.group.getObjectByName('draw-deck'), matrix = (): number[] => deck?.parent?.matrix.toArray() ?? [];
  landmark.group.traverse((mesh) => { if (mesh instanceof THREE.Mesh && mesh.name === 'ramp-deck') near.push(mesh); });
  assert.ok(deck instanceof THREE.Mesh);
  landmark.update(seen(1100, 140));
  const led = matrix();
  landmark.update(seen(1240));
  assert.deepEqual(matrix(), led);
  landmark.update(seen(falls[1]));
  assert.ok(near[0]?.visible && near.slice(1).every(({ visible }) => !visible));
});

interface Lamp {
  readonly at: THREE.Vector3;
  readonly tone: readonly [red: number, green: number, blue: number];
}

const lampsOf = (landmark: Landmark): Lamp[] => (landmark.overlays ?? []).flatMap((points) => {
  if (!(points instanceof THREE.Points)) return [];
  const place = points.geometry.getAttribute('position'), tone = points.geometry.getAttribute('aTone');
  return Array.from({ length: place.count }, (_, i): Lamp => ({ at: new THREE.Vector3().fromBufferAttribute(place, i), tone: [tone.getX(i), tone.getY(i), tone.getZ(i)] }));
});

test('the runway lamps stand on the kerb in front of the rails, where the driver sees them', () => {
  const { lamp } = SKY_RAMP_LOOK, { rail } = FRAME, tall = rail.kerb[1] + lamp.base[2] + lamp.collar[2] + lamp.lens[1];
  assert.ok(lamp.off + lamp.lens[0] / 2 < rail.ledge && lamp.off - lamp.lens[0] / 2 > 0);
  assert.ok(tall < rail.beams[0] - rail.beam / 2, `${tall}`);
  const left = lampsOf(buildSkyRamp(site)).filter(({ tone: [, , blue] }) => blue > 0.05).map(({ at, tone }) => ({ ...nearestOn(sky, at.x, at.z, SKY.parts - 20, SKY.leaps + 10), tone: tone[0] })).filter(({ lateral, progress }) => lateral > 0 && lateral < railOn(track, progress, 1) + DECK.ledge && progress > SKY.nose).sort((a, b) => a.progress - b.progress);
  assert.ok(left.length > 15);
  left.slice(1).forEach((one, i) => assert.ok(one.tone > (left[i]?.tone ?? 0), `${one.progress}`));
});

test('two red lamps mark the end of the rails at the tip, clear of the way, and the towers at the hinge carry two more and two amber ones that blink in turn', () => {
  const lamps = lampsOf(buildSkyRamp(site)), { rail, tip } = SKY_RAMP_LOOK, on = ({ at }: Lamp) => ({ ...nearestOn(sky, at.x, at.z, SKY.climbs - 20, SKY.leaps + 10), y: at.y });
  const red = lamps.filter(({ tone: [, green] }) => green < 0.1).map(on), amber = lamps.filter(({ tone: [, green, blue] }) => green > 0.1 && blue < 0.05).map(on), ends = red.filter(({ progress }) => progress > SKY.climbs + 20), high = red.filter(({ y }) => y > 10);
  assert.deepEqual([red.length, ends.length, high.length, amber.length], [4, 2, 2, 2]);
  for (const { progress, lateral, y } of ends) {
    assert.ok(Math.abs(progress - (SKY.leaps - rail.short - tip.back)) < 0.05 && Math.abs(lateral) > railOn(track, progress, lateral > 0 ? 1 : -1) + FRAME.rail.face);
    assert.ok(Math.abs(y - floorAt(sky, progress, 0) - FRAME.rail.post[1] - 0.1) < 0.05, `${y}`);
  }
  for (const { progress, lateral } of [...high, ...amber]) assert.ok(Math.abs(lateral) > railOn(track, progress, lateral > 0 ? 1 : -1) + DRAW_TOWER.out[0]);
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
    landmark.update(seen(DRAWBRIDGE.wave.trigger - 1));
    corners(landmark, (_x, _y, _z, name) => assert.fail(`${name} is shown before its wave`));
    landmark.update(seen(DRAWBRIDGE.wave.trigger + 1));
    corners(landmark, (_x, y, _z, name) => assert.ok(name.startsWith('draw-') && y < SEA_LEVEL - 5, `${name} pokes out at ${y}`));
    landmark.update(seen(wave.trigger - 1));
    corners(landmark, (_x, _y, _z, name) => assert.ok(name.startsWith('draw-'), `${name} is shown before its wave`));
    landmark.update(seen(wave.trigger + 1));
    if (make !== buildFork) corners(landmark, (_x, y, _z, name) => assert.ok(name.startsWith('draw-') || y < SEA_LEVEL + 0.6, `${name} pokes out at ${y}`));
    landmark.update(seen(wave.until - 0.5));
    corners(landmark, (_x, y, _z, name) => assert.ok(y < SEA_LEVEL - 2.5, `${name} still stands at ${y}`));
  }
});
