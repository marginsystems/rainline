import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createMirageUniforms, finish } from './mirage/finish.ts';
import { axlesOf, dressStreet, openStreetCar, standingStreetCar, STREET_CAR, streetFragment, streetMaterial, streetUniforms, streetVertex } from './street-car.ts';

const { kinds, parts } = STREET_CAR;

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

test('paint is a clear coat over a colour that is hardly metal, and only glass is seen through', () => {
  const body = streetMaterial('Body');
  assert.ok(body instanceof THREE.MeshPhysicalMaterial && body.clearcoat === 1 && body.metalness <= 0.15);
  for (const name of parts) assert.equal(streetMaterial(name).transparent, name === 'Glass');
});

test('a street car keeps the finish of the coast under its own', () => {
  const shared = createMirageUniforms(), uniforms = streetUniforms(new THREE.Vector3(0.33, 1.3, -1.3), false, 4), { vertexShader, fragmentShader } = THREE.ShaderLib.physical;
  const material = dressStreet(finish(streetMaterial('Body'), shared, 'parked', { world: 'night', near: true, fragment: 'totalEmissiveRadiance += vec3(0.01);' }), 'Body', uniforms), shader = { vertexShader, fragmentShader, uniforms: {} as Record<string, THREE.IUniform> };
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
