import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRROR_LAYER, UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { Bodywork, createHull, HULL, hullShape } from './hull.ts';

test('the shadow of the car is a closed shape about as big as the car', () => {
  const { points, faces } = hullShape(), edges = new Map<string, number>();
  for (let i = 0; i < faces.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
    const key = [faces[i + a] ?? -1, faces[i + b] ?? -1].sort((p, q) => p - q).join('-');
    edges.set(key, (edges.get(key) ?? 0) + 1);
  }
  assert.ok([...edges.values()].every((count) => count === 2));
  assert.equal(points.length, HULL.sections.length * 18);
  const box = new THREE.Box3().setFromArray(points).getSize(new THREE.Vector3());
  assert.ok(box.x > 1.8 && box.x < 2.1 && box.y < 1.1 && box.z > 4.2 && box.z < 4.8, box.toArray().join(' '));
});

test('the shadow caster draws nothing itself', () => {
  const hull = createHull();
  assert.ok(hull.geometry.getAttribute('position').array.every((value) => value === 0));
  assert.ok(hull.castShadow && hull.customDepthMaterial);
  assert.equal(hull.layers.mask, 1 << MIRROR_LAYER);
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.depth.vertexShader, fragmentShader: THREE.ShaderLib.depth.fragmentShader };
  Reflect.apply(hull.customDepthMaterial?.onBeforeCompile ?? (() => undefined), hull.customDepthMaterial, [shader, null]);
  assert.match(shader.vertexShader, /vec3 transformed = aPlace;/);
});

test('the bodywork goes and comes back exactly as it was, and the lamps stay on', () => {
  const car = new THREE.Group(), inside = new THREE.Group(), seat = new THREE.Mesh(), door = new THREE.Mesh(), glow = new THREE.Mesh(), lamp = new THREE.SpotLight(), body = new Bodywork();
  glow.layers.set(UNREFLECTED_LAYER);
  door.layers.enable(3);
  inside.add(seat);
  car.add(inside, door, glow, lamp);
  const masks = [seat, door, glow, lamp].map(({ layers }) => layers.mask);
  body.show(car, inside, false);
  body.show(car, inside, false);
  assert.deepEqual([seat, door, glow, lamp].map(({ layers }) => layers.mask), [masks[0], 0, masks[2], masks[3]]);
  assert.ok(lamp.visible && door.visible);
  body.show(car, inside, true);
  assert.deepEqual([seat, door, glow, lamp].map(({ layers }) => layers.mask), masks);
});
