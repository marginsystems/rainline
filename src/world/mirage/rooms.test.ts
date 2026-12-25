import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lampCover, ROOM_GLSL, ROOMS } from './rooms.ts';

test('an office ceiling is brighter than its floor, and its lamps cover only a small part of it', () => {
  const { shade, ceiling } = ROOMS, cover = lampCover.reduce((all, share) => all * share, 1);
  assert.ok(shade.ceiling > shade.floor * 2);
  assert.ok(cover > 0.04 && cover < 0.2, `${cover}`);
  assert.ok(ceiling.plain + ceiling.lamp * cover < 0.5, 'a melted ceiling is not white');
});

test('a lamp at home lights the things around it and leaves the far corners dim', () => {
  const { least, most, reach, wide, hung, drop, stands } = ROOMS.lamp, light = (metres: number): number => least + (most - least) * reach / (reach + metres * metres);
  assert.ok(light(0.5) > light(3) * 3 && light(0.5) > 1.5 && light(4) < 0.5);
  assert.ok(wide < 0.05 && hung > 0.3 && hung < 0.8 && drop < stands, 'some hang and some stand');
});

test('a crossing finishes out of sight, including the full stride and the soft edge', () => {
  const { walk } = ROOMS, reach = Math.max(walk.lean + walk.head, walk.shoulder, Math.max(walk.reach, walk.swing) + walk.limb);
  assert.ok(walk.margin > reach + walk.soft + walk.melts[1]);
  assert.ok(walk.tall[0] - walk.bob - walk.shoulder - walk.head * 2 > walk.hip);
  assert.ok(walk.melts[0] < walk.melts[1] && walk.melts[1] < walk.limb * 2);
  assert.ok(walk.behind[0] > walk.shoulder && walk.behind[1] < 1);
  assert.ok(walk.cloth > 0 && walk.cloth < walk.dark && walk.dark < 1);
});

test('only a few lit rooms have someone passing their window at any one time', () => {
  const { walk } = ROOMS;
  for (const width of [2.1, 4, 7]) for (const speed of walk.speed) for (const pause of walk.pause) {
    const crossing = (width + 2 * walk.margin) / speed, visible = walk.share * (width / speed) / (crossing + pause);
    assert.ok(visible > 0.06 && visible < 0.3, String(visible));
    assert.ok(speed / 30 < walk.head && speed / walk.stride < 1.2);
  }
});

test('no whole number slips into the room shader', () => {
  assert.deepEqual(ROOM_GLSL.replace(/textureSize\([^)]*\)/g, '').match(/(?:[(,]|[-+*/<>?:])\s*-?\d+(?![\d.eE])\b/g), null);
});
