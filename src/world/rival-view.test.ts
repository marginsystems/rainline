import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { letGo, LOOSE } from '../../sim/mirage/rival-loose.ts';
import { SHUTTER } from '../render/camera-shutter.ts';
import { openPack } from './mirage/pack.ts';
import { FLEET } from './rival-fleet.ts';
import type { RivalNote } from './rival-pack.ts';
import { CAR_LOOK } from './car-model.ts';
import { STORM } from '../fx/storm.ts';
import { beamOnRoad, finishesOf, RIVAL_LOOK, rollingOn, wheelPace } from './rival-view.ts';

const TYRES = { halfWidth: 0.185, lost: 0.025, step: 0.01 } as const;

test('wheels roll with the road, stand still when they lock, and spin when a rival pulls away', () => {
  assert.equal(wheelPace(40, false, null), 40);
  const locked = { ...letGo(1.5, true), rear: 0.9, front: 0.5 };
  assert.ok(Math.abs(wheelPace(40, false, locked) - 4) < 1e-9 && wheelPace(40, true, locked) === 20);
  const leaving = { ...locked, phase: 'gather' as const, front: 0 };
  assert.ok(Math.abs(wheelPace(2, false, leaving) - 2 - LOOSE.wheelspin * 0.9) < 1e-9 && wheelPace(2, true, leaving) === 2);
});

test('exhaust tips are steel on every rival, unless its file has a finish of its own', () => {
  const own = { colour: 0x111111, metalness: 0, roughness: 1 };
  assert.ok((finishesOf({})['TipMetal']?.metalness ?? 0) > 0.9);
  assert.deepEqual(finishesOf({ finishes: { TipMetal: own, Rim: own } }), { TipMetal: own, Rim: own });
  const style = { ...own, roughness: 0.3 };
  assert.deepEqual(finishesOf({ finishes: { TipMetal: own, Rim: own } }, { finishes: { Rim: style } }), { TipMetal: own, Rim: style });
});

test('the blur of a rival knows where its wheels are and how large they are', () => {
  const { wheels, rates } = rollingOn({ front: [-0.85, 0.35, 1.36], rear: [-0.84, 0.362, -1.35] });
  assert.deepEqual([wheels.toArray(), rates.toArray()], [[1.36, 0.35, -1.35, 0.362], [0, 0]]);
});

test('the tyres of every car lie inside the outline that keeps them sharp, down to the last two centimetres', async () => {
  await MeshoptDecoder.ready;
  const { carHalfExtents: [wide, tall], carCentreY, tyreAxle, tyreClear, tyreReach, tyreRound } = SHUTTER, glb = readFileSync('public/models/strada.glb');
  const { nodes }: { nodes: { name: string; translation?: [number, number, number] }[] } = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
  const own = ['WheelFR', 'WheelRR'].map((wanted) => ({ hub: nodes.find(({ name }) => name === wanted)?.translation, half: wide, name: wanted }));
  const others = FLEET.flatMap(({ id, file }) => {
    const raw = readFileSync(`public/${file}`), { hubs, shape } = openPack<RivalNote>(Uint8Array.from(raw[0] === 0x1f ? gunzipSync(raw) : raw).buffer, MeshoptDecoder).note;
    return [hubs.front, hubs.rear].map((hub) => ({ hub, half: shape?.half[0] ?? wide, name: id }));
  });
  for (const { hub, half, name } of [...own, ...others]) {
    assert.ok(hub, name);
    const [x, radius, z] = hub;
    assert.ok(Math.abs(x) - TYRES.halfWidth > half - tyreReach, `${name} ${x}`);
    for (let along = -radius; along <= radius; along += TYRES.step) {
      const tread = radius - Math.sqrt(radius ** 2 - along ** 2), kept = (Math.abs(z) + along - tyreAxle) ** 2 * tyreRound + tyreClear;
      assert.ok(kept > 0 && (tread > carCentreY - tall || kept < tread + TYRES.lost), `${name} ${along}: ${kept} above ${tread}`);
    }
  }
});

test('sunlight drowns what a tail lamp lays on the road, for the player and for the rivals', () => {
  const most = CAR_LOOK.tailSplashBrakeOpacity;
  assert.ok(most * CAR_LOOK.tailSplashByDay < 0.04 && RIVAL_LOOK.splash.braked * RIVAL_LOOK.splash.dayShare < 0.04);
  assert.ok(CAR_LOOK.tailSplashAtNight > CAR_LOOK.tailSplashByDay * 10);
  const { size: [wide, long], back, idle, braked } = RIVAL_LOOK.splash;
  assert.ok(wide < CAR_LOOK.tailSplashSize[0] && long < CAR_LOOK.tailSplashSize[1] && idle < braked && braked < most, 'the glow behind a rival is smaller than that of the car up close');
  assert.ok(back + long / 2 > -2 && back + long / 2 < 0, 'it begins under the bumper');
});

test('wet asphalt throws the headlights of a rival forward, so little of them lies on the road, and it comes on gently', () => {
  const { share, full } = RIVAL_LOOK.beamWet, nightRain = Number(/rainAmount: ([\d.]+)/.exec(readFileSync('src/world/mirage/venue.ts', 'utf8'))?.[1]);
  assert.equal(beamOnRoad(0, 0), 1);
  assert.ok(Math.abs(beamOnRoad(0, 1) - share) < 1e-9);
  assert.ok(full < nightRain * STORM.squallMinShare, 'the weakest squall of the night is wet enough');
  for (let wet = 0; wet < 1; wet += 0.01) assert.ok(beamOnRoad(0, wet) >= beamOnRoad(0, wet + 0.01) && beamOnRoad(0, wet) - beamOnRoad(0, wet + 0.01) < 0.04, `${wet}`);
  for (let day = 0; day < 1; day += 0.01) assert.ok(Math.abs(beamOnRoad(day, (1 - day) * nightRain) - beamOnRoad(day + 0.01, (0.99 - day) * nightRain)) < 0.04, `${day}`);
});
