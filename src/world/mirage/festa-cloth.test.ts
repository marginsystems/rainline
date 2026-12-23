import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { CLOTH_SHEET } from './festa-art.ts';
import { clothGeometry, clothReach, type Cloth } from './festa-cloth.ts';

const LOOSE = 0.2, flag: Cloth = { place: new THREE.Matrix4(), size: [2, 1], cell: CLOTH_SHEET.flags[0], steps: [8, 4], hold: (across) => LOOSE * (1 - across), run: [-1, 0.25], strength: 1, phase: 0.3, sag: 0.1 };
const near = (value: number, wanted: number, slack = 1e-5): void => assert.ok(Math.abs(value - wanted) < slack, `${value} is not ${wanted}`);

test('a cloth hangs down from the middle of its top edge', () => {
  const geometry = clothGeometry(flag);
  geometry.computeBoundingBox();
  const { boundingBox: box } = geometry;
  assert.ok(box);
  near(box.min.x, -1);
  near(box.max.x, 1);
  near(box.max.y, 0);
  near(box.min.y, -1.1);
});

test('the held edge stays still and the wind knows how steep the rest is', () => {
  const geometry = clothGeometry(flag), position = geometry.getAttribute('position'), free = geometry.getAttribute('aFree');
  for (let i = 0; i < position.count; i++) {
    near(free.getX(i), LOOSE * (1 - position.getX(i)) / 2);
    near(free.getY(i), -LOOSE / 2);
    near(free.getZ(i), 0);
  }
});

test('a cloth shows its own picture and nothing beside it', () => {
  const uv = clothGeometry(flag).getAttribute('uv'), [left, top, wide, tall] = flag.cell, [width, height] = CLOTH_SHEET.size;
  for (let i = 0; i < uv.count; i++) {
    const x = uv.getX(i) * width, y = (1 - uv.getY(i)) * height;
    assert.ok(x > left && x < left + wide && y > top && y < top + tall, `${x}, ${y}`);
  }
});

test('the strongest gust with a car beside it moves a cloth less than three and a half times its freedom', () => {
  assert.equal(clothReach(0, 1), 0);
  assert.ok(clothReach(LOOSE, 1) > LOOSE && clothReach(LOOSE, 1) < LOOSE * 3.5);
});
