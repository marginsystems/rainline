import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { roadSample } from '../../../sim/world/roads.ts';
import { buildWorld, shoreAt } from '../../../sim/world/world.ts';
import { FIELD_GLSL, fieldBareShare, fieldSoilShare, fieldTrailAt, HILL_TERRAIN } from './hill-terrain.ts';
import { bakeGrassField, GRASS_VERT, grassMaskAt, gullyCount, HILL_EROSION, HILL_RIDGES, hillsHeightAt, LUSH_GRASS, MOUND_MESH, moundErosion, moundGeometry, moundRidge, moundSurfaceHeight } from './lush-grass.ts';

const world = buildWorld(MALIBU);

test('grassMaskAt clears roads, buildings, garages, ramps, and beach sand while keeping open parks and hills lush', () => {
  const canyon = world.roads.find((road) => road.id === 'canyon');
  assert.ok(canyon);
  const midCanyon = roadSample(canyon, Math.floor(canyon.samples.length / 2));
  assert.equal(grassMaskAt(world, midCanyon.x, midCanyon.z).density, 0);

  const block = world.blocks[0];
  assert.ok(block);
  assert.equal(grassMaskAt(world, (block.minX + block.maxX) / 2, (block.minZ + block.maxZ) / 2).density, 0);

  const garage = world.garages[0];
  assert.ok(garage);
  assert.equal(grassMaskAt(world, garage.x, garage.z).density, 0);

  const ramp = world.ramps[0];
  assert.ok(ramp);
  assert.equal(grassMaskAt(world, ramp.x, ramp.z).density, 0);

  assert.equal(grassMaskAt(world, -120, shoreAt(MALIBU, -120) - 10).density, 0);

  const park = grassMaskAt(world, -300, 220);
  assert.ok(park.density > 0.9, `expected lush park grass, got ${park.density}`);

  const hill = MALIBU.mounds[1];
  assert.ok(hill);
  const onHill = grassMaskAt(world, hill.x, hill.z);
  assert.ok(onHill.density > 0.9, `expected lush hill grass, got ${onHill.density}`);
  assert.ok(onHill.height > hill.height * 0.8, `expected hillside height near ${hill.height}, got ${onHill.height}`);
});

test('moundSurfaceHeight stays zero outside each mound footprint and peaks smoothly inside', () => {
  const mound = MALIBU.mounds[0];
  assert.ok(mound);
  assert.equal(moundSurfaceHeight(mound, mound.x + mound.rx + 1, mound.z), 0);
  assert.equal(moundSurfaceHeight(mound, mound.x, mound.z + mound.rz + 1), 0);
  const peak = moundSurfaceHeight(mound, mound.x, mound.z);
  assert.ok(peak > mound.height * 0.9 && peak <= mound.height);
  assert.equal(hillsHeightAt(MALIBU.mounds, mound.x, mound.z), peak);
});

test('bakeGrassField packs half-float dimensions cleanly across Malibu bounds', () => {
  const field = bakeGrassField(world);
  assert.equal(field.width, LUSH_GRASS.fieldWidth);
  assert.equal(field.height, LUSH_GRASS.fieldHeight);
  assert.equal(field.halfData.length, LUSH_GRASS.fieldWidth * LUSH_GRASS.fieldHeight * 4);
  assert.equal(field.minX, MALIBU.bounds.minX);
  assert.equal(field.spanX, MALIBU.bounds.maxX - MALIBU.bounds.minX);
});

const bigHill = { x: -820, z: -380, rx: 160, rz: 150, height: 70 };

test('hills are carved into gullies and spurs down their flanks', () => {
  const ring = 0.55;
  const depths: number[] = [];
  for (let i = 0; i < 720; i++) {
    const angle = (i / 720) * Math.PI * 2;
    depths.push(moundErosion(bigHill, bigHill.x + Math.cos(angle) * ring * bigHill.rx, bigHill.z + Math.sin(angle) * ring * bigHill.rz));
  }
  const deepest = Math.max(...depths), highest = Math.min(...depths);
  assert.ok(deepest > bigHill.height * HILL_EROSION.depth * 0.5);
  assert.ok(highest < 0);
  let crossings = 0;
  const middle = (deepest + highest) / 2;
  for (let i = 0; i < depths.length; i++) if (((depths[i] ?? 0) > middle) !== ((depths[(i + 1) % depths.length] ?? 0) > middle)) crossings++;
  assert.ok(crossings / 2 >= gullyCount(bigHill) * 0.6);
});

test('erosion spares the crest, the toe and small garden mounds', () => {
  assert.ok(Math.abs(moundErosion(bigHill, bigHill.x, bigHill.z)) < 1e-9);
  assert.ok(Math.abs(moundErosion(bigHill, bigHill.x + bigHill.rx, bigHill.z)) < 1e-9);
  assert.ok(Math.abs(moundErosion({ x: 62, z: 7, rx: 16, rz: 9, height: 1.42 }, 64, 8)) < 1e-9);
  for (let i = 0; i < 64; i++) {
    const angle = (i / 64) * Math.PI * 2;
    assert.ok(moundSurfaceHeight(bigHill, bigHill.x + Math.cos(angle) * 30, bigHill.z + Math.sin(angle) * 30) > 0);
  }
});

test('hill meshes sit on the carved surface and tuck their rim under the field', () => {
  const geometry = moundGeometry(bigHill);
  const position = geometry.getAttribute('position');
  let rim = 0;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    if (y === MOUND_MESH.baseDrop) rim++;
    else assert.ok(Math.abs(y - moundSurfaceHeight(bigHill, x, z)) < 0.01);
  }
  assert.ok(rim >= MOUND_MESH.segments[0]);
  assert.ok((geometry.getIndex()?.count ?? 0) / 3 < 40000);
  assert.ok((moundGeometry(bigHill, 0.35).getIndex()?.count ?? 0) < (geometry.getIndex()?.count ?? 0));
});

test('grass thins out over the bare dirt patches the field shader paints', () => {
  let bareSeen = 0;
  for (let x = -1400; x <= 1400; x += 37) {
    for (let z = -700; z <= 500; z += 41) {
      const sample = grassMaskAt(world, x, z);
      const bare = fieldBareShare(x, z, sample.height);
      assert.ok(sample.density <= 1 - bare + 1e-9);
      if (bare > 0.5) bareSeen++;
    }
  }
  assert.ok(bareSeen > 0);
});

test('bare dirt keeps clumped tufts but roads and lots stay clear', () => {
  let tufted = 0;
  for (let x = -1400; x <= 1400; x += 37) {
    for (let z = -700; z <= 500; z += 41) {
      const sample = grassMaskAt(world, x, z);
      assert.ok(sample.bare >= 0 && sample.bare <= 1);
      if (sample.density === 0) assert.equal(sample.bare, 0);
      if (sample.bare > 0.5) tufted++;
    }
  }
  assert.ok(tufted > 0);
  const [from, to] = LUSH_GRASS.bareTuft;
  assert.ok(from > 0.5 && to > from && to < 1, 'only the densest clumps survive on bare dirt');
  assert.ok(LUSH_GRASS.bareTuftGate[0] > 0 && LUSH_GRASS.bareTuftGate[1] < 0.5);
  const alphas = bakeGrassField(world).halfData.filter((_, i) => i % 4 === 3);
  assert.ok(alphas.some((value) => value === 0) && alphas.some((value) => value > 0), 'the baked field carries the bare share in alpha');
});

test('the near field is a dense mat of cured grass, not scattered tufts', () => {
  const nearPerSquareMetre = LUSH_GRASS.nearCount / LUSH_GRASS.nearTile ** 2;
  const farPerSquareMetre = LUSH_GRASS.farCount / LUSH_GRASS.farTile ** 2;
  assert.ok(nearPerSquareMetre >= 180, `near ${nearPerSquareMetre}`);
  assert.ok(farPerSquareMetre >= 10, `far ${farPerSquareMetre}`);
  assert.ok(LUSH_GRASS.nearScale >= 0.33);
});

test('filtered tuft alpha stays under the gate wherever the ground has no grass', () => {
  const field = bakeGrassField(world);
  const alpha = (col: number, row: number): number => THREE.DataUtils.fromHalfFloat(field.halfData[(row * field.width + col) * 4 + 3] ?? 0);
  let checked = 0;
  for (let x = field.minX; x < field.minX + field.spanX; x += 4.3) {
    for (let z = field.minZ; z < field.minZ + field.spanZ; z += 5.9) {
      const sample = grassMaskAt(world, x, z);
      if (sample.density > 0 || fieldSoilShare(x, z, sample.height) >= 1) continue;
      const u = ((x - field.minX) / field.spanX) * (field.width - 1);
      const v = ((z - field.minZ) / field.spanZ) * (field.height - 1);
      const col = Math.floor(u);
      const row = Math.floor(v);
      if (col + 1 >= field.width || row + 1 >= field.height) continue;
      const fu = u - col;
      const fv = v - row;
      const filtered = alpha(col, row) * (1 - fu) * (1 - fv) + alpha(col + 1, row) * fu * (1 - fv) + alpha(col, row + 1) * (1 - fu) * fv + alpha(col + 1, row + 1) * fu * fv;
      assert.ok(filtered < LUSH_GRASS.bareTuftGate[0], `tuft alpha ${filtered} at ${x}, ${z}`);
      checked++;
    }
  }
  assert.ok(checked > 1000);
});

test('tall hills rise to a lopsided ridge crest while the rim and low field mounds stay put', () => {
  const tall = MALIBU.mounds.filter((mound) => mound.height >= HILL_RIDGES.minHeight);
  assert.ok(tall.length >= 15);
  let lopsided = 0;
  for (const mound of tall) {
    for (let step = 0; step < 16; step++) {
      const angle = (step / 16) * Math.PI * 2;
      assert.ok(Math.abs(moundRidge(mound, Math.cos(angle), Math.sin(angle)).radius - 1) < 1e-9);
    }
    const ring = Array.from({ length: 32 }, (_, step) => moundRidge(mound, 0.5 * Math.cos((step / 32) * Math.PI * 2), 0.5 * Math.sin((step / 32) * Math.PI * 2)));
    const radii = ring.map((sample) => sample.radius);
    assert.ok(Math.max(...radii) - Math.min(...radii) > 0.1);
    const opposite = ring.slice(0, 16).map((sample, step) => Math.abs(sample.radius - (ring[step + 16]?.radius ?? sample.radius)));
    if (Math.max(...opposite) > 0.03) lopsided++;
    for (const sample of ring) assert.ok(sample.summit <= 1 && sample.summit >= 1 - HILL_RIDGES.summitDrop);
  }
  assert.equal(lopsided, tall.length);
  const low = MALIBU.mounds.find((mound) => mound.height < HILL_RIDGES.minHeight);
  assert.ok(low);
  assert.deepEqual(moundRidge(low, 0.3, 0.4), { radius: 0.5, summit: 1 });
});

test('grass thins out over the two-track rut lanes the field shader paints', () => {
  const { gauge, rutCover, flat } = HILL_TERRAIN.field;
  let lanes = 0;
  for (let x = -1400; x < 1400; x += 0.37) {
    for (let z = -700; z < 800; z += 23.1) {
      const trail = fieldTrailAt(x, z);
      if (trail.patch < 1 || Math.abs(trail.across - gauge / 2) > 0.05) continue;
      const sample = grassMaskAt(world, x, z);
      if (sample.height >= flat[0]) continue;
      lanes++;
      assert.ok(sample.density <= 1 - fieldSoilShare(x, z, sample.height) + 1e-9);
      assert.ok(sample.density <= 1 - rutCover + 1e-9, `grass ${sample.density} in a rut at ${x}, ${z}`);
    }
  }
  assert.ok(lanes > 20, `${lanes} rut lane points on flat ground`);
});

test('each grass blade drops out over the rut lane it stands on, since the baked field is too coarse to hold one', () => {
  const texelMetres = (MALIBU.bounds.maxX - MALIBU.bounds.minX) / (LUSH_GRASS.fieldWidth - 1);
  assert.ok(texelMetres > HILL_TERRAIN.field.rutHalfWidth * 4);
  assert.ok(GRASS_VERT.includes(FIELD_GLSL));
  assert.ok(GRASS_VERT.includes('fieldRutShare(fieldAcross(world), rutPatch,'));
  assert.ok(GRASS_VERT.indexOf('coverage *= 1.0 - rut;') < GRASS_VERT.indexOf('float keep ='));
});
