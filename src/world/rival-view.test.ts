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
import { finishesOf, wheelPace } from './rival-view.ts';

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
