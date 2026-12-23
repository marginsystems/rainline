import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { openPack } from './mirage/pack.ts';
import { finFloor, FINS, liftFins, type FinCut } from './rival-fins.ts';
import { FLEET } from './rival-fleet.ts';
import { RIVAL_PACK, type RivalNote } from './rival-pack.ts';

const CUT: FinCut = { wide: 0.5, along: [-1.5, -2.1], low: 0.1, high: [0.3, 0.1], bend: 2, keel: { half: 0.02, foot: 0.2 }, side: 0.4, outside: { edge: [[-1.7, 0.1], [-1.9, 0.2], [-2.1, 0.2]], back: -2.2 } };
const near = (is: number, wanted: number): void => assert.ok(Math.abs(is - wanted) < 1e-6, `${is} instead of ${wanted}`);
const same = (place: Float32Array, wanted: readonly number[]): void => wanted.forEach((value, i) => near(place[i] ?? Number.NaN, value));

async function undertray(file: string): Promise<Float32Array> {
  await MeshoptDecoder.ready;
  const raw = readFileSync(`public/${file}`), pack = openPack<RivalNote>(Uint8Array.from(raw[0] === 0x1f ? gunzipSync(raw) : raw).buffer, MeshoptDecoder);
  return new Float32Array(pack.note.pieces.filter(({ material }) => material === FINS.material).flatMap(({ name }) => [...pack.part(`${name}-place`)].flatMap((value, i) => (i % 4 === 3 ? [] : [value * RIVAL_PACK.metresPerUnit]))));
}

test('the fins are cut along the curve of the tunnel above them, except the one that holds the lamp', () => {
  assert.equal(finFloor(CUT, 0.2, -1.4), 0);
  near(finFloor(CUT, -0.2, -1.8), 0.1 + 0.22 * 0.25);
  near(finFloor(CUT, 0.2, -2.5), 0.32);
  near(finFloor(CUT, 0.01, -1.8), 0.1 + 0.201 * 0.25);
  near(finFloor(CUT, 0.01, -2.1), 0.2);
});

test('beside the tunnel the cut follows its own line, and a car without one is left alone there', () => {
  const { outside, ...plain } = CUT;
  [-1.6, -1.7, -1.8, -1.9, -2, -2.4].forEach((z, i) => near(finFloor(CUT, 0.7, z), [0, 0.1, 0.15, 0.2, 0.2, 0.2][i] ?? 0));
  assert.equal(finFloor(plain, 0.7, -2), 0);
  assert.ok(outside);
});

test('a place above the cut stays where it is, and one that is lifted stays between the walls', () => {
  const place = Float32Array.of(0.2, 0.05, -1.8, 0.2, 0.4, -1.8, 0.2, 0.05, -1, -0.45, 0.05, -2.1, 0.45, 0.4, -2.1);
  liftFins(place, CUT);
  same(place, [0.2, 0.1 + 0.22 * 0.25, -1.8, 0.2, 0.4, -1.8, 0.2, 0.05, -1, -0.4, 0.345, -2.1, 0.45, 0.4, -2.1]);
});

test('nothing beside the tunnel reaches further back than the bumper that hides it', () => {
  const place = Float32Array.of(0.7, 0.3, -2.3, 0.7, 0.3, -2, 0.2, 0.4, -2.3), { outside, ...plain } = CUT, before = [...place];
  liftFins(place, plain);
  assert.deepEqual([...place], before);
  liftFins(place, CUT);
  same(place, [0.7, 0.3, outside?.back ?? 0, 0.7, 0.3, -2, 0.2, 0.4, -2.3]);
});

test('no fin of a rival hangs below its tunnel as a black tooth', async () => {
  for (const { id, file, fins } of FLEET) {
    if (!fins) continue;
    const place = await undertray(file), { wide, along: [front, back], keel } = fins, { keel: _, ...whole } = fins;
    const deepest = (): number => {
      let most = 0;
      for (let i = 0; i < place.length; i += 3) {
        const [x = 0, y = 0, z = 0] = place.subarray(i, i + 3);
        if (Math.abs(x) < wide && Math.abs(x) > (keel?.half ?? 0) && z < front) most = Math.max(most, finFloor(whole, x, Math.max(z, back)) - y);
      }
      return most;
    };
    assert.ok(deepest() > 0.1, `${id} has fins to cut`);
    liftFins(place, fins);
    assert.ok(deepest() < 0.001, `${id} still shows ${deepest()} m`);
  }
});
