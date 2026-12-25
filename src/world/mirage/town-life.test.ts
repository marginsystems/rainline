import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { HOUSE_ROW, loadDress } from './dress.ts';
import { createMirageUniforms } from './finish.ts';
import { loadKit } from './kit.ts';
import { DAY } from './sky.ts';
import { TOWN_BAYS } from './town-bays.ts';
import { balcony, balconyAt, buildTownLife, frontOf, HUNG_LIGHT, LAUNDRY_WIND, LEDGE_LIGHT, roofOf, tank, TOWN_LIFE, washing } from './town-life.ts';
import { TOWN_SKIN } from './town-skin.ts';
import { loneHouses } from './town.ts';

const house = new THREE.BoxGeometry(8, 12, 6).translate(0, 6, 0);

test('the roof and front of a house are found where they stand', () => {
  assert.ok(Math.abs(roofOf(house)(1, 1) - 12) < 1e-6);
  assert.ok(Math.abs(frontOf(house)(1, 5) - 3) < 1e-6);
  assert.ok(!Number.isFinite(roofOf(house)(9, 1)));
  assert.ok(!Number.isFinite(frontOf(house)(1, 14)));
});

test('washing hangs under its line and stays on it', () => {
  const cloths = washing(3);
  cloths.computeBoundingBox();
  const box = cloths.boundingBox ?? new THREE.Box3();
  assert.ok(box.max.y <= 0.001 && box.min.y < -TOWN_LIFE.laundry.drop[0]);
  assert.ok(box.max.x <= TOWN_LIFE.laundry.wide / 2 + 0.01 && box.min.x >= -TOWN_LIFE.laundry.wide / 2);
});

test('each garment is pinned along the rope and folds independently below it', () => {
  const { linen, laundry, seed } = TOWN_LIFE;
  const stride = linen.columns + 1, size = stride * linen.profile.length;
  let shirts = 0, towels = 0;
  for (let kind = 0; kind < laundry.kinds; kind++) {
    const shape = washing(seed + kind), points = shape.getAttribute('position'), wind = shape.getAttribute('aLinen'), normals = shape.getAttribute('normal');
    assert.equal(points.count, size * laundry.cloths);
    const phases = new Set<number>();
    for (let start = 0; start < points.count; start += size) {
      const width = (row: number): number => points.getX(start + (row + 1) * stride - 1) - points.getX(start + row * stride);
      if (width(0) < width(1)) shirts++;
      else towels++;
      phases.add(wind.getX(start));
      const folds: number[] = [];
      for (let i = start; i < start + size; i++) {
        assert.equal(wind.getX(i), wind.getX(start));
        assert.ok(normals.getZ(i) > 0);
        if (i < start + stride) assert.equal(Math.hypot(points.getY(i), points.getZ(i)), 0);
        if (i >= start + size - stride) folds.push(points.getZ(i));
      }
      assert.ok(Math.max(...folds) - Math.min(...folds) > laundry.loose / 2);
    }
    assert.equal(phases.size, laundry.cloths);
  }
  assert.ok(shirts > 0 && towels > 0);
});

test('gusts lift both full and balcony-sized hems clear of the wall without stretching them', () => {
  const { linen, balconies, seed } = TOWN_LIFE;
  const shape = washing(seed), points = shape.getAttribute('position'), wind = shape.getAttribute('aLinen'), uv = shape.getAttribute('uv');
  for (const scale of [1, balconies.cloth[1]]) {
    let largest = 0;
    for (let i = 0; i < points.count; i++) {
      if (uv.getY(i) !== 1) continue;
      const y = points.getY(i) * scale, z = points.getZ(i), depths: number[] = [];
      for (let frame = 0; frame < 120; frame++) {
        const waves = linen.speed.map((rate, j) => Math.sin(frame * rate / 24 - points.getX(i) * (linen.across[j] ?? 0) - (linen.lag[j] ?? 0) + (j ? wind.getX(i) : 0)));
        const angle = wind.getY(i) * (linen.lean + linen.gust * (waves[0] ?? 0) + linen.ripple * (waves[1] ?? 0));
        const height = y * Math.cos(angle) + z * Math.sin(angle), depth = z * Math.cos(angle) - y * Math.sin(angle);
        assert.ok(height < 0 && depth > 0);
        assert.ok(Math.abs(Math.hypot(height, depth) - Math.hypot(y, z)) < 1e-6);
        depths.push(depth);
      }
      largest = Math.max(largest, Math.max(...depths) - Math.min(...depths));
    }
    assert.ok(largest > 0.14);
  }
});

test('the harbour street renders the moving fabric on instanced, probe-lit lines', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => new Response(readFileSync(`public/${String(url)}`));
  try {
    const [kit, dress] = await Promise.all([loadKit('mirage/houses/houses.bin'), loadDress()]);
    const shared = createMirageUniforms(), life = buildTownLife({ kit }, dress, shared);
    const at = frameAlong(buildTrack(MIRAGE_COAST), 1820, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
    life.update({ x: at.x, z: at.z, yaw: Math.atan2(at.tx, at.tz), detail: 1 });
    const place = new THREE.Matrix4(), lines: THREE.Vector3[] = [];
    for (const mesh of life.group.children) {
      if (!(mesh instanceof THREE.InstancedMesh) || mesh.material.name !== 'town-laundry') continue;
      const shape: THREE.BufferGeometry = mesh.geometry;
      assert.equal(shape.getAttribute('aLinen').count, shape.getAttribute('position').count);
      const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
      Reflect.apply(mesh.material.onBeforeCompile, mesh.material, [shader, null]);
      assert.equal(shader.uniforms.uTime, shared.uTime);
      assert.ok(shader.vertexShader.includes(LAUNDRY_WIND.body) && shader.fragmentShader.includes('probeLight('));
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, place);
        const centre = new THREE.Vector3().setFromMatrixPosition(place);
        if (Math.hypot(centre.x - at.x, centre.z - at.z) < 50 && shape.getAttribute('position').count === TOWN_LIFE.laundry.cloths * (TOWN_LIFE.linen.columns + 1) * TOWN_LIFE.linen.profile.length && new THREE.Vector3().setFromMatrixScale(place).x > 0.9) lines.push(centre);
      }
    }
    assert.ok(lines.length >= 4);
    for (const [i, one] of lines.entries()) for (const two of lines.slice(i + 1)) {
      if (Math.abs(one.y - two.y) < 0.01) assert.ok(one.distanceTo(two) >= TOWN_LIFE.laundry.wide);
    }
  } finally {
    globalThis.fetch = original;
  }
});

test('a balcony has its floor at the foot of its window, not somewhere on the wall below it', () => {
  const [x, y] = balconyAt({ low: 1, high: 2, storey: 2, sill: 1.1 });
  assert.ok(x === 1.5 && Math.abs(y - (2 * TOWN_BAYS.storey + 1.1)) < 1e-9);
});

test('a balcony hangs on the wall with its railing in front and bars only on the railing', () => {
  const { wide, deep, slab, tall, brackets, colours } = TOWN_LIFE.balconies, made = balcony(), uv = made.getAttribute('uv'), colour = made.getAttribute('color'), position = made.getAttribute('position');
  made.computeBoundingBox();
  const box = made.boundingBox ?? new THREE.Box3();
  assert.ok(Math.abs(box.min.y + slab + brackets.tall) < 1e-6 && Math.abs(box.max.y - tall) < 1e-6 && Math.abs(box.min.z) < 1e-6 && Math.abs(box.max.z - deep) < 1e-6 && Math.abs(box.max.x - wide / 2) < 1e-6);
  assert.ok(position.count / 3 < 80);
  for (let i = 0; i < uv.count; i++) assert.equal(uv.getY(i) > 1.5, Math.abs(colour.getX(i) - colours.behind[0]) < 1e-6);
});

test('a balcony on a wall that faces away from the sun takes no sun on its sides, so no light leaks past the house', () => {
  const normal = balcony().getAttribute('normal'), across = Math.hypot(DAY.sun[0], DAY.sun[2]), way = new THREE.Vector3();
  let sides = 0;
  for (const turn of [-1, 0, 1].map((side) => side * Math.PI / 4)) for (let i = 0; i < normal.count; i++) {
    way.fromBufferAttribute(normal, i);
    if (way.y > 0 || way.z < 0) continue;
    assert.ok(way.dot(new THREE.Vector3(Math.sin(turn) * across, DAY.sun[1], -Math.cos(turn) * across)) <= 0, `corner ${i} looks to ${way.toArray().join(', ')}`);
    if (way.x !== 0) sides++;
  }
  assert.ok(sides > 0);
});

test('balconies and washing take the warm shade of the walls they hang on, by day only', () => {
  const { high } = TOWN_SKIN.light.filled;
  assert.ok(HUNG_LIGHT.includes(`* vec3(${high.join(', ')})`) && HUNG_LIGHT.includes('* (1.0 - uTurn) * (1.0 - uDusk));') && high[0] > high[2]);
  assert.ok(LEDGE_LIGHT.startsWith(`reflectedLight.directDiffuse *= mix(vec3(1.0), vec3(${TOWN_SKIN.light.sun.join(', ')}), (1.0 - uTurn) *`) && LEDGE_LIGHT.endsWith(HUNG_LIGHT));
});

test('a water tank stands on its feet', () => {
  const vat = tank();
  vat.computeBoundingBox();
  assert.ok(Math.abs((vat.boundingBox?.min.y ?? 0) - TOWN_LIFE.tanks.foot) < 1e-6);
});

test('a house far from every other is lone, a street is not', () => {
  const wide = Object.keys(HOUSE_ROW).length, places = [[0, 0], [9, 0], [18, 0], [9, 9], [400, 0]], houses = new Float32Array(places.length * wide);
  places.forEach(([x = 0, z = 0], row) => {
    houses[row * wide + HOUSE_ROW.x] = x;
    houses[row * wide + HOUSE_ROW.z] = z;
  });
  assert.deepEqual(loneHouses(houses), [false, false, false, false, true]);
});

test('washing is faded by day, never a row of pure colours', () => {
  const { colours, day, keep } = TOWN_LIFE.laundry;
  for (const colour of colours) {
    const luma = colour[0] * 0.2126 + colour[1] * 0.7152 + colour[2] * 0.0722, seen = colour.map((part, i) => (luma + (part - luma) * keep) * (day[i] ?? 0));
    assert.ok(Math.max(...seen) < 0.46 && Math.min(...seen) > Math.max(...seen) * 0.35, seen.join());
  }
});
