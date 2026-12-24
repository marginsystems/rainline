import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { CHASE_VIEW, metresPerPixel, NATIVE_HEIGHT_PIXELS } from '../render/pixel-footprint.ts';
import { coatFragment, coatVertex } from './car-coat.ts';
import { createPaintShop } from './car-paint.ts';
import { CAR_SEAMS, closeGaps, seamPoints, STRADA_GAPS, STRADA_SEAMS, stradaPaint, type Place, type SeamLine } from './car-seams.ts';
import { RIVAL_FINISH } from './rival-finish.ts';

const CHECK = { step: 0.01, apart: 0.035, moved: 2000, points: 66, exact: 0.000002, float: 5126, header: 20, seen: 0.5 } as const;

const { vertexShader, fragmentShader } = THREE.ShaderLib.physical;
const glb = readFileSync(new URL('../../public/models/strada.glb', import.meta.url)), size = glb.readUInt32LE(12);
const { meshes, materials, accessors, bufferViews }: {
  meshes: { primitives: { material: number; attributes: { POSITION: number } }[] }[];
  materials: { name: string }[];
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number }[];
  bufferViews: { byteOffset?: number; byteStride?: number }[];
} = JSON.parse(glb.toString('utf8', CHECK.header, CHECK.header + size));

function bodywork(): THREE.Group {
  const car = new THREE.Group();
  for (const { primitives } of meshes) for (const { material, attributes } of primitives) {
    const name = materials[material]?.name, accessor = accessors[attributes.POSITION], view = bufferViews[accessor?.bufferView ?? -1];
    if (!accessor || !view || accessor.componentType !== CHECK.float || (name !== 'Paint' && name !== 'PanelGap')) continue;
    const start = CHECK.header + 8 + size + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0), stride = view.byteStride ?? 12, place = new Float32Array(accessor.count * 3);
    for (let i = 0; i < place.length; i++) place[i] = glb.readFloatLE(start + Math.floor(i / 3) * stride + (i % 3) * 4);
    const finish = new THREE.MeshStandardMaterial();
    finish.name = name;
    car.add(new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(place, 3)), finish));
  }
  return car;
}

const placesOf = (car: THREE.Group, finish: string): number[][] => car.children.flatMap((node) => (node instanceof THREE.Mesh && node.material.name === finish ? [Array.from<number>(node.geometry.getAttribute('position').array)] : []));

const along = (line: SeamLine): Place[] => line.slice(1).flatMap((to, i) => {
  const from = line[i] ?? to, count = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) / CHECK.step);
  return Array.from({ length: count }, (_, k): Place => [from[0] + (to[0] - from[0]) * k / count, from[1] + (to[1] - from[1]) * k / count, from[2] + (to[2] - from[2]) * k / count]);
});

test('every drawn gap runs along edges of the paint over its whole length, on the left of the car as on the right', () => {
  const car = bodywork(), before = placesOf(car, 'Paint');
  closeGaps(car);
  const edges = placesOf(car, 'Paint').flatMap((place, part) => Array.from({ length: place.length / 3 }, (_, i) => place.slice(i * 3, i * 3 + 3)).filter((edge, i) => edge.some((value, axis) => value !== before[part]?.[i * 3 + axis])));
  for (const line of [...STRADA_GAPS.rear, ...STRADA_GAPS.front]) for (const hand of [-1, 1]) for (const [x, y, z] of along(line)) {
    const away = Math.min(...edges.map(([edgeX = 0, edgeY = 0, edgeZ = 0]) => Math.hypot(edgeX - x * hand, edgeY - y, edgeZ - z)));
    assert.ok(away < CHECK.apart, `${x * hand} ${y} ${z}: ${away}`);
  }
});

test('the panels meet on the drawn lines: no edge moves further than the reach, nothing else moves, and a second pass changes nothing', () => {
  const car = bodywork(), before = placesOf(car, 'Paint'), sheets = placesOf(car, 'PanelGap'), moved = closeGaps(car), after = placesOf(car, 'Paint');
  assert.ok(moved > CHECK.moved && sheets.length > 0);
  let furthest = 0;
  before.forEach((place, part) => place.forEach((value, i) => { furthest = Math.max(furthest, Math.abs((after[part]?.[i] ?? 0) - value)); }));
  assert.ok(furthest > 0 && furthest <= STRADA_SEAMS.reach, `${furthest}`);
  assert.deepEqual(placesOf(car, 'PanelGap'), sheets);
  closeGaps(car);
  placesOf(car, 'Paint').forEach((place, part) => place.forEach((value, i) => assert.ok(Math.abs((after[part]?.[i] ?? 0) - value) < CHECK.exact, `${value}`)));
});

test('each half of the car knows its own lines, and the door sill meets where the halves meet', () => {
  const { middle, rear, front } = STRADA_SEAMS;
  for (const [, , z] of rear.flat()) assert.ok(z <= middle, `${z}`);
  for (const [, , z] of front.flat()) assert.ok(z >= middle, `${z}`);
  const ends = (lines: readonly SeamLine[]): Place[] => lines.flat().filter(([, , z]) => z === middle);
  assert.deepEqual(ends(rear), ends(front));
  assert.equal(ends(rear).length, 1);
});

test('a line starts at its first point, so no cut joins the end of one line to the start of the next', () => {
  const lines: SeamLine[] = [[[0, 1, 2], [3, 4, 5], [6, 7, 8]], [[9, 9, 9], [1, 1, 1]]];
  assert.deepEqual(seamPoints(lines).map((point) => point.toArray()), [[0, 1, 2, 1], [3, 4, 5, 0], [6, 7, 8, 0], [9, 9, 9, 1], [1, 1, 1, 0]]);
});

test('a cut is drawn at least a pixel wide, stays dark in the whole chase view and is gone before it could flicker', () => {
  const { half, pixels, dark, fade: [from, to] } = CAR_SEAMS, { nearMetres, farMetres, widestFovDegrees } = CHASE_VIEW, pixel = (metres: number): number => metresPerPixel(metres, widestFovDegrees, NATIVE_HEIGHT_PIXELS);
  assert.ok(2 * pixels >= 1, `${pixels}`);
  for (const metres of [nearMetres, farMetres]) {
    const shown = dark * Math.sqrt(half / Math.max(half, pixel(metres) * pixels));
    assert.ok(shown > CHECK.seen, `${metres} m: ${shown}`);
  }
  assert.ok(pixel(farMetres) < from && to < 0.06);
});

test('the lip beside a cut stops tilting the reflection before the drawn line covers it, on the player car and on the rivals', () => {
  for (const [from, to] of [STRADA_SEAMS.resolved, RIVAL_FINISH.seams.resolved]) assert.ok(from < to && to * CAR_SEAMS.pixels < CAR_SEAMS.lip, `${from} ${to}`);
});

test('the painted gaps fit the current shader, bring no name twice and leave the livery its own uniforms', () => {
  const { dressing } = createPaintShop(null), chosen = stradaPaint(dressing), source = coatFragment(fragmentShader, chosen), names = [...source.matchAll(/^\s*uniform \w+ (\w+)/gm)].map(([, name]) => name);
  assert.ok(source.includes(chosen.surface) && coatVertex(vertexShader, chosen.vertex).includes('vRest = aRest;'));
  assert.ok(chosen.surface.startsWith(dressing.surface) && chosen.key !== dressing.key);
  assert.ok(names.length > 20 && new Set(names).size === names.length, names.filter((name, i) => names.indexOf(name) !== i).join(', '));
  for (const name of Object.keys(chosen.uniforms)) assert.ok(names.includes(name), name);
  for (const [name, uniform] of Object.entries(dressing.uniforms)) assert.equal(chosen.uniforms[name], uniform, name);
  assert.equal(chosen.uniforms['uSeams']?.value.length, [...STRADA_SEAMS.rear, ...STRADA_SEAMS.front].flat().length);
});

test('the lines leave room beside the livery in the 224 uniform vectors that every WebGL2 device grants', () => {
  assert.ok([...STRADA_SEAMS.rear, ...STRADA_SEAMS.front].flat().length <= CHECK.points);
});
