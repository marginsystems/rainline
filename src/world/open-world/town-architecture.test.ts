import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coastalHomeByForm, coastalRoof, entrance, porch, roofGeometry, storefrontCanopy, type ArchitecturePart } from './town-architecture.ts';

test('the four home styles keep distinct profiles, trim, and palettes', () => {
  const styles = [0, 1, 2, 3].map(coastalHomeByForm);
  assert.equal(new Set(styles.map((style) => style.name)).size, 4);
  assert.equal(new Set(styles.map((style) => style.roof)).size, 3);
  assert.equal(new Set(styles.map((style) => style.rise)).size, 4);
  assert.equal(new Set(styles.map((style) => style.door)).size, 4);
  for (const style of styles) {
    const pieces: ArchitecturePart[] = [];
    coastalRoof(pieces, style, 12, -8, 7, Math.PI / 2, 18, 21);
    const roof = pieces.find((part) => part.kind === style.roof);
    assert.ok(roof && roof.size[0] > 18 && roof.size[2] > 18 && roof.y + roof.size[1] > 8);
    assert.ok(pieces.some((part) => part.kind === 'metal' && part.tint === style.trim));
  }
});

test('roof geometry presents outward slopes and closes its footprint', () => {
  const hip = roofGeometry('hip-roof');
  const points = hip.getAttribute('position'), normals = hip.getAttribute('normal');
  const slopes = [0, 3, 6, 9, 12, 15];
  for (const offset of slopes) {
    assert.ok(normals.getY(offset) > 0);
    const mx = (points.getX(offset) + points.getX(offset + 1) + points.getX(offset + 2)) / 3;
    const mz = (points.getZ(offset) + points.getZ(offset + 1) + points.getZ(offset + 2)) / 3;
    assert.ok(mx * normals.getX(offset) + mz * normals.getZ(offset) > 0);
  }
  for (const kind of ['roof', 'hip-roof', 'shed-roof'] as const) {
    const geometry = roofGeometry(kind);
    geometry.computeBoundingBox();
    assert.equal(geometry.boundingBox?.min.y, 0);
    assert.equal(geometry.boundingBox?.max.y, 1);
  }
});

test('ground level doors have a step, surround, glazed insert, and handle', () => {
  const kinds: ArchitecturePart['kind'][] = [];
  entrance((kind) => kinds.push(kind), 3, 0, 1.1, 0x445566, 0xeeeeee, false);
  assert.ok(kinds.filter((kind) => kind === 'wall').length >= 4);
  assert.ok(kinds.filter((kind) => kind === 'metal').length >= 2);
  assert.ok(kinds.includes('glass') && kinds.includes('lit'));
});

test('a porch aligns its walkable entry with an off-centre door', () => {
  const entry = 2.4;
  const parts: ArchitecturePart[] = [];
  porch((kind, x, y, z, size, tint) => parts.push({ kind, x, y, z, size, tint, yaw: 0 }), coastalHomeByForm(1), entry, 19.2, 3.3, 4.8);
  const [landing, step, roof, mat] = parts;
  assert.equal(landing?.x, entry);
  assert.equal(step?.x, entry);
  assert.equal(roof?.x, entry);
  assert.equal(mat?.x, entry);
  assert.ok(step && landing && step.z > landing.z);
  assert.ok(parts.slice(4).every((part) => Math.abs(part.x - entry) > 0.55));
});

test('dark shop bays keep their physical canopy and fittings', () => {
  const litKinds: ArchitecturePart['kind'][] = [], darkKinds: ArchitecturePart['kind'][] = [];
  storefrontCanopy((kind) => litKinds.push(kind), 0, 5, 3.4, 0x445566, 0xeeeeee, true);
  storefrontCanopy((kind) => darkKinds.push(kind), 0, 5, 3.4, 0x445566, 0xeeeeee, false);
  assert.deepEqual(litKinds.slice(0, -1), darkKinds.slice(0, -1));
  assert.equal(litKinds.at(-1), 'lit');
  assert.equal(darkKinds.at(-1), 'metal');
});

test('the pitched canvas meets its valance and returns to the mounting wall', () => {
  const pieces: ArchitecturePart[] = [];
  storefrontCanopy((kind, x, y, z, size, tint, pitch = 0) => pieces.push({ kind, x, y, z, size, tint, pitch, yaw: 0 }), 0, 4.8, 3.5, 0x768983, 0x434a45, false, true);
  const [fabric, hem] = pieces;
  assert.ok(fabric?.pitch && hem);
  const halfReach = Math.cos(fabric.pitch) * fabric.size[2] / 2;
  const halfFall = Math.sin(fabric.pitch) * fabric.size[2] / 2;
  assert.ok(Math.abs(fabric.z - halfReach) < 0.001);
  assert.ok(Math.abs(fabric.z + halfReach - hem.z) < 0.001);
  assert.ok(Math.abs(fabric.y - halfFall - (hem.y + hem.size[1] / 2)) < 0.001);
});
