import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { SEA_LEVEL } from '../../../sim/mirage/sky-way.ts';
import { buildTrack } from '../../../sim/track.ts';
import { createMirageUniforms } from './finish.ts';
import { HEAVE, settledAt } from './heave.ts';
import { POUR, pourCurtain, pourSkin, RUNS_OFF, type PourFlow } from './pour.ts';
import { SLIPWAY } from './slipway.ts';
import { floorAt, nearestOn, rampSections, slipSections, spotOn, waysOf } from './way-deck.ts';

const main = buildTrack(MIRAGE_COAST), { track: sky } = waysOf(main).sky, both = (): { left: boolean; right: boolean } => ({ left: true, right: true });

test('water hangs from the free edges of a section, clear of the deck, down into the sea', () => {
  for (const section of [rampSections(main).at(-3), slipSections(main)[9]]) {
    assert.ok(section);
    const position = pourCurtain(sky, section, both)?.getAttribute('position'), wide = section.rows[0]?.left ?? 0;
    assert.ok(position);
    let low = Infinity, high = -Infinity;
    for (let i = 0; i < position.count; i++) {
      const { lateral, progress } = nearestOn(sky, position.getX(i), position.getZ(i), section.from - 20, section.to + 20), y = position.getY(i);
      [low, high] = [Math.min(low, y), Math.max(high, y - floorAt(sky, Math.min(progress, section.to), 0))];
      assert.ok(Math.abs(lateral) > wide || progress > section.to - 0.15, `${progress} ${lateral}`);
    }
    assert.ok(low < SEA_LEVEL && low > SEA_LEVEL - 1.5 && high < 0, `${low} ${high}`);
  }
});

test('a joint can stop pouring once the next section has closed it, the free edges run on and nobody has to ask for it', () => {
  const [section] = slipSections(main).slice(12), flows = (flow?: PourFlow): readonly [lives: readonly number[], inside: readonly number[]] => {
    const spread = section && pourCurtain(sky, section, both, flow)?.getAttribute('aFlow');
    assert.ok(spread);
    const all = Array.from({ length: spread.count }, (_, i) => i), sorted = (values: readonly number[]): readonly number[] => [...new Set(values)].sort((a, b) => a - b);
    return [sorted(all.map((i) => spread.getX(i))), sorted(all.map((i) => spread.getY(i)))];
  };
  assert.deepEqual(flows({ joint: 15, inside: 0.25 }), [[15, POUR.lasts], [0.25]]);
  assert.deepEqual(flows(), [[POUR.lasts], [1]]);
});

test('the water of a joint outlasts the moment it closes, but not by much', () => {
  const { slip } = HEAVE.waves, { joint, inside } = SLIPWAY.pour, [first, second] = slipSections(main).slice(12).map(({ main: at }) => settledAt(slip, at));
  assert.ok(first !== undefined && second !== undefined && second > first);
  assert.ok(joint > second - first && joint < 3 * (second - first));
  assert.ok(inside > 0 && inside < 0.3);
});

test('the front of every curtain looks away from the deck, so that the one behind the piles can be a veil', () => {
  const face = new THREE.Triangle(), way = new THREE.Vector3(), spot = new THREE.Vector3();
  let seen = 0;
  for (const section of [...slipSections(main), ...rampSections(main)]) {
    const curtain = pourCurtain(sky, section, both), position = curtain?.getAttribute('position'), index = curtain?.getIndex(), row = section.rows[Math.floor(section.rows.length / 2)];
    if (!position || !index || !row) continue;
    const middle = new THREE.Vector3(...spotOn(sky, (section.from + section.to) / 2, (row.left + row.right) / 2));
    seen++;
    for (let i = 0; i < index.count; i += 3) {
      face.setFromAttributeAndIndices(position, index.getX(i), index.getX(i + 1), index.getX(i + 2));
      face.getNormal(way);
      face.getMidpoint(spot).sub(middle).setY(0);
      assert.ok(way.dot(spot) > 0, `${section.from} ${i} ${way.dot(spot)}`);
    }
  }
  assert.ok(seen > 40, `${seen}`);
});

test('a side that meets the road gives no water', () => {
  const [section] = rampSections(main);
  assert.ok(section);
  const count = (left: boolean, right: boolean): number => pourCurtain(sky, section, () => ({ left, right }))?.getAttribute('position').count ?? 0;
  assert.ok(count(false, false) < count(true, false) || count(true, false) === 0);
  assert.ok(count(true, false) <= count(true, true));
});

test('the falling water thins out on its way down and its last drops fade instead of vanishing', () => {
  const { sheets, look } = POUR;
  assert.ok(Math.abs(sheets.share.reduce((sum, part) => sum + part, 0) - 1) < 1e-9);
  assert.ok(sheets.thins > 0 && sheets.dries > 0.1 && sheets.dries < 0.4);
  assert.ok(look.veil.left < 1 && look.alpha[1] < 0.85 && look.alpha[0] < look.alpha[1]);
});

test('the falling water ends within two seconds, has clean shader text and the light of the hour', () => {
  assert.ok(POUR.lasts / 60 > 1.2 && POUR.lasts / 60 < 2);
  const { material, update } = pourSkin(createMirageUniforms(), 'pour');
  assert.ok(!/NaN|undefined|Infinity/.test(material.vertexShader + material.fragmentShader + RUNS_OFF));
  update(1200, 0);
  const day = material.uniforms['uKey']?.value.x;
  update(1200, 1);
  assert.ok(day > (material.uniforms['uKey']?.value.x ?? 1) && material.uniforms['uNow']?.value === 1200);
});
