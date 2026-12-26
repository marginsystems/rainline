import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createCraft } from '../../sim/mirage/craft.ts';
import { SEA_LEVEL } from '../../sim/mirage/sky-way.ts';
import { CRAFT_FX, createCraftFx, type CraftBody } from './craft-fx.ts';
import { TRAIL } from './craft-trail.ts';
import { createSeaTextures } from './sea-textures.ts';

const DT = 1 / 60, SPEED = 52, still = () => createSeaTextures(() => ({ loaded: Promise.resolve(), sent: Promise.resolve() }));

function boatAt(metres: number, splash = 0): CraftBody {
  const craft = createCraft();
  craft.kind = 'boat';
  craft.afloat = 1;
  craft.splash = splash;
  return { x: 0, y: SEA_LEVEL - 0.1, z: metres, yaw: 0, pitch: 0, roll: 0, speed: SPEED, airborne: false, craft };
}
const car = (metres: number): CraftBody => ({ ...boatAt(metres), y: 0, craft: createCraft() });
const frame = (seconds: number, z = 0) => ({ dt: DT, seconds, daylight: 1, eye: new THREE.Vector3(0, -5, z) });

test('a car on the road costs nothing, a boat shows its wake and spray, and the last of it goes on its own', () => {
  const fx = createCraftFx(still()), shown = (): string[] => (fx.group.visible ? fx.overlays.filter(({ visible }) => visible).map(({ name }) => name) : []);
  fx.update([car(0), null], frame(0));
  assert.deepEqual(shown(), []);
  let seconds = 0, z = 0;
  const run = (steps: number, body: (z: number) => CraftBody): void => {
    for (let i = 0; i < steps; i++) {
      seconds += DT;
      z += SPEED * DT;
      fx.update([body(z)], frame(seconds, z - 6));
    }
  };
  run(30, boatAt);
  assert.deepEqual(shown().sort(), ['craft-drops-0', 'craft-mist-0', 'craft-sheets-0', 'craft-wake-0']);
  run(1, (at) => boatAt(at, 9));
  assert.ok(shown().includes('craft-burst-drops-0') && shown().includes('craft-crown-0') && shown().includes('craft-splash-ring-0'));
  run(20, (at) => ({ ...car(at), y: SEA_LEVEL + 1 }));
  assert.ok(shown().includes('craft-wet-tracks-0'));
  run(Math.ceil((TRAIL.outlives + 3) / DT), car);
  assert.deepEqual(shown(), []);
});

test('a jump back in time or place wipes the old trail away', () => {
  const fx = createCraftFx(still());
  const sail = (from: number): void => { for (let i = 0; i < 20; i++) fx.update([boatAt(i)], frame(from + i * DT, i)); };
  sail(5);
  assert.equal(fx.group.visible, true);
  fx.update([car(900)], frame(5.4, 900));
  assert.equal(fx.group.visible, false);
  sail(6);
  fx.update([car(20)], frame(1, 20));
  assert.equal(fx.group.visible, false);
  assert.equal(fx.overlays.length, new Set(fx.overlays.map(({ name }) => name)).size);
  assert.ok(Math.max(...Object.values(CRAFT_FX.lasts)) < TRAIL.outlives);
});

test('wiping the trails hides them at once, also when no frame follows because the course has changed', () => {
  const fx = createCraftFx(still());
  for (let i = 0; i < 20; i++) fx.update([boatAt(i)], frame(i * DT, i));
  assert.equal(fx.group.visible, true);
  fx.clear();
  assert.equal(fx.group.visible, false);
});

test('a weaker device throws a share of the drops and the mist, the desktop all of them, and the same meshes stay', () => {
  const fx = createCraftFx(still()), counts = (): number[] => fx.overlays.flatMap(({ name, geometry }) => (/drops|mist/.test(name) && geometry instanceof THREE.InstancedBufferGeometry ? [geometry.instanceCount] : []));
  fx.update([boatAt(0)], frame(0));
  const all = counts();
  assert.ok(all.length === TRAIL.bodies * 4 && Math.min(...all) > 0);
  fx.update([boatAt(1)], { ...frame(DT, 1), share: 0.25 });
  assert.deepEqual(counts(), all.map((count) => Math.round(count * 0.25)));
  fx.update([boatAt(2)], frame(2 * DT, 2));
  assert.deepEqual(counts(), all);
});
