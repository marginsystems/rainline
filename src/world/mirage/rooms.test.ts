import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lampCover, ROOM_GLSL, ROOMS } from './rooms.ts';

test('an office ceiling is brighter than its floor, and its lamps cover only a small part of it', () => {
  const { shade, ceiling } = ROOMS, cover = lampCover.reduce((all, share) => all * share, 1);
  assert.ok(shade.ceiling > shade.floor * 2);
  assert.ok(cover > 0.04 && cover < 0.2, `${cover}`);
  assert.ok(ceiling.plain + ceiling.lamp * cover < 0.5, 'a melted ceiling is not white');
});

test('no whole number slips into the room shader', () => {
  assert.deepEqual(ROOM_GLSL.replace(/textureSize\([^)]*\)/g, '').match(/(?:[(,]|[-+*/<>?:])\s*-?\d+(?![\d.eE])\b/g), null);
});
