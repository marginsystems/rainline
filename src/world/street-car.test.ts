import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createMirageUniforms, finish } from './mirage/finish.ts';
import { axlesOf, closeRims, dressStreet, lensLine, markLamps, openStreetCar, standingStreetCar, STREET_CAR, streetFragment, streetMaterial, streetUniforms, streetVertex } from './street-car.ts';

const { kinds, lamp, parts, wheel: { back, cap, hub, disc, lip, gap } } = STREET_CAR;

function part(name: string, places: readonly (readonly [number, number, number])[], kind: number): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(places.flat(), 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(places.flatMap(() => [0, 1, 0]), 3));
  geometry.setAttribute('_look', new THREE.BufferAttribute(Uint8Array.from(places.flatMap(() => [120, 0, 255, kind])), 4, true));
  const mesh = new THREE.Mesh(geometry);
  mesh.name = name;
  return mesh;
}

function wheel(kind: number, z: number): THREE.Mesh {
  return part('Trim', [[0.7, 0, z], [0.7, 0.66, z], [0.7, 0.33, z - 0.33], [0.7, 0.33, z + 0.33]], kind);
}

function car(): THREE.Group {
  const trim = wheel(kinds.frontTyre, 1.3), rear = wheel(kinds.rearTyre, -1.25), group = new THREE.Group(), merged = new THREE.BufferGeometry();
  for (const [name, wide, normalized] of [['position', 3, false], ['normal', 3, false], ['_look', 4, true]] as const) {
    const rows = [trim, rear].flatMap(({ geometry }) => [...geometry.getAttribute(name).array]);
    merged.setAttribute(name, new THREE.BufferAttribute(name === '_look' ? Uint8Array.from(rows) : Float32Array.from(rows), wide, normalized));
  }
  trim.geometry = merged;
  group.add(part('Body', [[0.9, 0.2, 2], [-0.9, 1.4, -2], [0, 1, 0]], kinds.paint), trim, part('Glass', [[0, 1, 0], [0.5, 1, 0], [0.5, 1.2, 0]], 11), part('Far', [[3, 0, 9], [-3, 4, -9], [0, 1, 0]], kinds.paint));
  return group;
}

test('a street car opens as its four parts, and any other file does not', () => {
  const opened = openStreetCar(car());
  assert.ok(opened);
  assert.deepEqual([...opened.parts.keys()].toSorted(), [...parts].toSorted());
  assert.ok(Math.abs(opened.bounds.max.z - 2) < 1e-6 && Math.abs(opened.bounds.max.x - 0.9) < 1e-6);
  const other = new THREE.Group();
  other.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
  assert.equal(openStreetCar(other), null);
});

test('the wheels turn about the middle of their own tyres', () => {
  const axles = axlesOf(openStreetCar(car())?.parts.get('Trim'));
  assert.ok(Math.abs(axles.x - 0.33) < 1e-6 && Math.abs(axles.y - 1.3) < 1e-6 && Math.abs(axles.z + 1.25) < 1e-6);
});

test('each part is drawn by a shader of its own, and a shader that lost its hooks is refused', () => {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.physical, drawn = parts.map((name) => streetFragment(fragmentShader, name));
  assert.equal(new Set(drawn).size, parts.length);
  for (const text of drawn) assert.doesNotMatch(text, /NaN|undefined|Infinity/);
  assert.match(streetVertex(vertexShader), /attribute vec4 _look;/);
  assert.throws(() => streetVertex('void main(){}'));
  assert.throws(() => streetFragment('#include <common>', 'Trim'));
});

function lenses(centres: readonly (readonly [number, number])[], [rough, metal]: readonly [number, number]): THREE.BufferGeometry {
  const places = centres.flatMap(([x, y]) => [[x - 0.02, y, 2], [x + 0.02, y, 2], [x, y - 0.02, 2], [x, y + 0.02, 2], [-x, y, 2]]), geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(places.flat(), 3));
  geometry.setAttribute('_look', new THREE.BufferAttribute(Uint8Array.from(places.flatMap(() => [Math.round(rough * 255), Math.round(metal * 255), 255, 0])), 4, true));
  return geometry;
}

test('the far lamp knows where the three lenses of the near lamp sit', () => {
  const line = lensLine(lenses([[0.55, 0.7], [0.63, 0.71], [0.71, 0.72]], lamp.lens));
  assert.ok(line && line[0].distanceTo(new THREE.Vector2(0.55, 0.7)) < 1e-6 && line[1].distanceTo(new THREE.Vector2(0.71, 0.72)) < 1e-6);
  assert.equal(lensLine(lenses([[0.55, 0.7]], [0.4, 0])), null);
  assert.equal(lensLine(undefined), null);
  const far = part('Far', [[0.55, 0.7, 2], [-0.55, 0.7, 2], [-0.71, 0.72, 2], [0.63, 0.75, 2]], kinds.day).geometry, plate = part('Far', [[0.1, 0.5, 2]], kinds.plate).geometry;
  const at = (row: number): THREE.Vector2 => new THREE.Vector2(far.getAttribute('uv').getX(row), far.getAttribute('uv').getY(row));
  markLamps(far, line);
  assert.ok(at(0).length() < 1e-6 && at(1).length() < 1e-6 && at(2).distanceTo(new THREE.Vector2(2, 0)) < 1e-6);
  assert.ok(Math.abs(at(3).y) > lamp.radius);
  plate.setAttribute('uv', new THREE.Float32BufferAttribute([0.25, 0.75], 2));
  markLamps(plate, line);
  assert.deepEqual([...plate.getAttribute('uv').array], [0.25, 0.75]);
  markLamps(far, null);
  assert.ok(Math.abs(at(0).y) > lamp.radius);
  assert.doesNotThrow(() => markLamps(undefined, line));
});

test('rims and lamps are worked out on the parts that hold them, dark by day and with rings in order', () => {
  const drawn = (name: (typeof parts)[number]): string => streetFragment(THREE.ShaderLib.physical.fragmentShader, name);
  for (const name of ['Trim', 'Far'] as const) assert.ok(drawn(name).includes('rimTone = streetRing(') && /lampCore = [^0]/.test(drawn(name)), name);
  for (const name of ['Body', 'Glass'] as const) assert.ok(!drawn(name).includes('rimTone') && !drawn(name).includes('lampCore'), name);
  assert.ok(drawn('Trim').includes('rimSide * vEye.x'), 'a wheel seen from behind or below keeps its own tyre');
  assert.ok(cap < hub && hub < disc[0] && disc[0] < disc[1] && disc[1] < lip && lip < gap[0] && gap[0] < gap[1] && gap[1] < 1);
  assert.ok(lamp.bowl < 0.15 && lamp.clear < 0.15 && lamp.day < lamp.dusk);
});

test('the plate behind the spokes of a driving car closes the wheel for the passes that never roll it', () => {
  const axles = new THREE.Vector3(0.33, 1.3, -1.3), spots = [[0.87, 0.33, 1.52, 51, 255, kinds.front], [0.8, 0.52, 1.3, 204, 0, kinds.front], [-0.8, 0.33, -1.1, 204, 0, kinds.rear], [0.7, 0, 1.3, 204, 0, kinds.frontTyre]] as const, trim = new THREE.BufferGeometry();
  trim.setAttribute('position', new THREE.Float32BufferAttribute(spots.flatMap(([x, y, z]) => [x, y, z]), 3));
  trim.setAttribute('_look', new THREE.BufferAttribute(Uint8Array.from(spots.flatMap(([, , , rough, metal, kind]) => [rough, metal, 255, kind])), 4, true));
  trim.setAttribute('uv', new THREE.Float32BufferAttribute(spots.flatMap(() => [0.25, 0.75]), 2));
  closeRims(trim, axles);
  const rows = (name: string): number[][] => spots.map((_, row) => trim.getAttribute(name).array.slice(row * trim.getAttribute(name).itemSize, (row + 1) * trim.getAttribute(name).itemSize)).map((row) => [...row]), like = (got: readonly number[] | undefined, wanted: readonly number[]): void => assert.ok(got?.every((value, at) => Math.abs(value - (wanted[at] ?? NaN)) < 1e-6), `${got} ${wanted}`);
  const [spoke, front, rear, tyre] = rows('position'), marks = rows('uv');
  like(spoke, [0.87, 0.33, 1.52]);
  like(front, [0.87 - back.under, 0.33 + 0.19 * back.reach, 1.3]);
  like(rear, [back.under - 0.87, 0.33, -1.3 + 0.2 * back.reach]);
  like(tyre, [0.7, 0, 1.3]);
  for (const [row, wanted] of [[0.87, 1], [0.8, back.grow / back.reach], [-0.8, back.grow / back.reach], [0.25, 0.75]].entries()) like(marks[row], wanted);
  assert.doesNotThrow(() => closeRims(undefined, axles));
  const { vertexShader } = THREE.ShaderLib.physical;
  assert.ok(streetVertex(vertexShader, 'Trim').includes('rimClosed') && !streetVertex(vertexShader, 'Far').includes('rimClosed'));
});

test('paint is a clear coat over a colour that is hardly metal, and only glass is seen through', () => {
  const body = streetMaterial('Body');
  assert.ok(body instanceof THREE.MeshPhysicalMaterial && body.clearcoat === 1 && body.metalness <= 0.15);
  for (const name of parts) assert.equal(streetMaterial(name).transparent, name === 'Glass');
});

test('a street car keeps the finish of the coast under its own', () => {
  const shared = createMirageUniforms(), uniforms = streetUniforms(new THREE.Vector3(0.33, 1.3, -1.3), false, 4), { vertexShader, fragmentShader } = THREE.ShaderLib.physical;
  const material = dressStreet(finish(streetMaterial('Body'), shared, 'parked', { world: 'night', fragment: 'totalEmissiveRadiance += vec3(0.01);' }), 'Body', uniforms), shader = { vertexShader, fragmentShader, uniforms: {} as Record<string, THREE.IUniform> };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  assert.equal(shader.uniforms['uTurn'], shared.uTurn);
  assert.equal(shader.uniforms['uOneCar'], uniforms.uOneCar);
  assert.equal(uniforms.uOneCar.value.x, 4);
  const own = shader.fragmentShader.indexOf('float streetDust = streetDirt(vRest);'), after = shader.fragmentShader.indexOf('totalEmissiveRadiance += vec3(0.01);');
  assert.ok(own > 0 && after > own);
  assert.match(material.customProgramCacheKey(), /\|street-Body$/);
  assert.notEqual(material.customProgramCacheKey(), dressStreet(streetMaterial('Body'), 'Body', uniforms).customProgramCacheKey());
});

test('a standing car leaves out the version for far away and carries the paint on its body', () => {
  const standing = standingStreetCar(car(), 0x8f979c), names = standing.children.map(({ name }) => name);
  assert.deepEqual(names.toSorted(), ['Body', 'Glass', 'Trim']);
  const body = standing.children.find(({ name }) => name === 'Body');
  assert.ok(body instanceof THREE.Mesh && body.material instanceof THREE.MeshStandardMaterial);
  assert.equal(body.material.color.getHex(), 0x8f979c);
  for (const child of standing.children) assert.ok(child instanceof THREE.Mesh && child.material instanceof THREE.MeshStandardMaterial && 'STREET_ALIKE' in (child.material.defines ?? {}), `${child.name} would wait for the attribute of a driving car`);
  assert.equal(streetVertex(THREE.ShaderLib.physical.vertexShader).split('#if defined( USE_INSTANCING ) && !defined( STREET_ALIKE )').length, 3);
  assert.throws(() => standingStreetCar(new THREE.Group(), 0xffffff));
});
